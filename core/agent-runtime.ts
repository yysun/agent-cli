// @ts-check
/**
 * Agent Runtime
 *
 * Purpose:
 * - Bridge Agent CLI chat state into `llm-runtime` using its environment and turn-loop conventions.
 *
 * Key features:
 * - Resolves provider settings from environment variables.
 * - Uses the `llm-runtime` completion loop while preserving Agent CLI-owned prompt layering.
 * - Keeps the system prompt outside persisted chats while preserving conversation and tool messages.
 * - Uses matching plan evidence before presenting a plain-text completion for planned work.
 * - Ends a turn on the model's plain reply (`defaultTextResponseMode: 'final_text'`), like Claude Code and Codex, and withholds `ask_user_input` when no human can answer.
 *
 * Recent changes:
 * - 2026-07-28: Migrated approval and human-input cancellation to `llm-runtime` 0.7.0.
 * - 2026-07-27: Added `selectPersistableMessages` so a rejected turn can be saved without orphaned tool calls.
 * - 2026-06-10: Added a shared host guard so unresolved tool-call results cannot be persisted as completed turns.
 * - 2026-06-04: Allowed hosts to pass filtered runtime skill roots so prompt inventory and `load_skill` stay aligned.
 * - 2026-05-27: Tightened JSDoc boundary types so editor check-js sees runtime options and callbacks correctly.
 * - 2026-05-28: Updated for `llm-runtime` 0.6.3 runtime-owned tool permissions and `answer_delta` events.
 * - 2026-05-27: Preserved plain-text final responses when the runtime rejects only the missing control-tool wrapper without persisting rejected retry drafts.
 * - 2026-05-27: Let `llm-runtime` own the default completion tool surface so simple chat does not expose mutating tools that require write evidence.
 * - 2026-05-27: Forwarded answer delta events as assistant content for improved control-tool answer streaming.
 * - 2026-05-27: Routed stream-off turns through runtime `complete(...)` and preserved provider response metadata for CLI diagnostics.
 * - 2026-05-27: Exposed shared runtime selection so CLI startup diagnostics no longer duplicate provider/model default logic.
 * - 2026-05-27: Switched from `runCompletionLoop` to `complete(...)` so the loop defaults to control-tool termination; added `onFinalAnswerToolCall` / `onNeedUserInputToolCall` / `onBlockedToolCall` handlers that populate `finalText` from the model's control-tool output.
 * - 2026-05-26: Aligned runtime `load_skill` roots with opt-in global skill discovery.
 * - 2026-05-26: Point runtime defaults at `.env` and CLI flags.
 * - 2026-05-23: Renamed workspace root and AGENTS.md prompt parameters while preserving compatibility aliases.
 * - 2026-05-07: Added `llm-runtime` orchestration for the CLI.
 * - 2026-05-11: Layered built-in prompt, AGENTS.md, and skill inventory in explicit order.
 * - 2026-05-20: Added tool-result duration and argument context for richer CLI trace rendering.
 * - 2026-05-16: Migrated the host adapter to the `llm-runtime` 0.5.0 completion loop API.
 * - 2026-05-23: Added a CLI tool-call handler hook for terminal-native user input tools.
 */
import { resolve as resolvePath } from 'node:path';
import {
  complete,
  createAskUserInputResult,
  createRuntime,
  normalizeAskUserInputOutcome,
  streamComplete,
} from 'llm-runtime';
import type {
  AskUserInputCancellationReason,
  BuiltInToolName,
  LLMChatMessage,
  LLMEnvironmentOptions,
  LLMProviderConfigs,
  LLMProviderName,
  LLMRuntimeCompleteOptions,
  LLMRuntimeToolApprovalResponse,
  LLMToolExecutionContext,
  PendingHumanInput,
  ProviderConfig,
  ReasoningEffort,
  RuntimeToolApprovalCancellation,
  ToolPermission,
} from 'llm-runtime';

import { buildSkillInventoryMessage, isGlobalSkillLoadingEnabled } from './agent-files.js';
import { GLOBAL_SKILLS_ROOTS, SKILLS_ROOT, WORKSPACE_ROOT } from './paths.js';
import { describeToolFailureArtifact, PLAN_TOOL_NAME, TurnPlan } from './turn-plan.js';
import type { TurnPlanSnapshot } from './turn-plan.js';

type RuntimeAgentConfig = {
  provider?: LLMProviderName;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  maxToolTurns?: number;
  toolPermission?: ToolPermission;
  reasoningEffort?: ReasoningEffort;
  webSearch?: boolean | { searchContextSize?: 'low' | 'medium' | 'high' };
};

type RuntimeSettings = {
  provider: LLMProviderName;
  model: string;
  providers: LLMProviderConfigs;
};

type RuntimeToolHandlerResult =
  | { handled: false }
  | { handled: true; result: unknown };

export type HumanInputCancellation = {
  kind: 'human_input';
  reason: AskUserInputCancellationReason;
  toolCallId: string;
  toolName: string;
  message?: string;
};

export type ChatTurnCancellation =
  | RuntimeToolApprovalCancellation
  | HumanInputCancellation;

type ChatTurnBase = {
  messages: any[];
};

export type CompletedChatTurn = ChatTurnBase & {
  status: 'completed';
  assistantText: string;
};

export type PendingChatTurn = ChatTurnBase & {
  status: 'tool_calls';
  toolCalls: any[];
  assistantText: string;
};

export type CancelledChatTurn = ChatTurnBase & {
  status: 'cancelled';
  assistantText: '';
  cancellation: ChatTurnCancellation;
};

export type ChatTurnResult =
  | CompletedChatTurn
  | PendingChatTurn
  | CancelledChatTurn;

type RuntimeToolCallHandler = (request: {
  toolCall: any;
  toolName: string;
  arguments?: string;
  parsedArguments: Record<string, unknown>;
  context: LLMToolExecutionContext;
  executeDefault: () => Promise<unknown>;
}) => Promise<RuntimeToolHandlerResult | undefined> | RuntimeToolHandlerResult | undefined;

type RunChatTurnParams = {
  chat: { id: string; messages: any[]; createdAt?: string; updatedAt?: string };
  userMessage: string;
  stream?: boolean;
  onStreamChunk?: (chunk: {
    content?: string;
    reasoningContent?: string;
    reasoning?: string;
    reasoningText?: string;
    thinking?: string;
    error?: unknown;
    errors?: unknown[];
    warnings?: unknown[];
  }) => void;
  onModelResponse?: (response: {
    type?: string;
    stopKind?: string;
    providerStopReason?: string;
    usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  }) => void;
  onToolCall?: (toolCall: { id: string; name: string; arguments?: string }) => void;
  onToolResult?: (toolResult: { id: string; name: string; result: unknown; arguments?: string; durationMs?: number }) => void;
  onPlanUpdate?: (plan: TurnPlanSnapshot) => void;
  handleToolCall?: RuntimeToolCallHandler;
  /** False when nobody can answer `ask_user_input` (a one-shot run without a terminal). */
  humanInputAvailable?: boolean;
  historyMessageLimit?: number;
  builtInSystemPrompt: string;
  workspaceSystemPrompt?: string;
  projectSystemPrompt?: string;
  skillInventory: Array<{ skillId: string; description?: string }>;
  runtimeSkillRoots?: string[];
  agentConfig?: RuntimeAgentConfig;
  approvalGate?: {
    requestApproval?: (
      request: Record<string, unknown>,
    ) => Promise<LLMRuntimeToolApprovalResponse> | LLMRuntimeToolApprovalResponse;
  };
  abortSignal?: AbortSignal;
};

// Object selections are allowlists in llm-runtime, so list every built-in. `satisfies` makes a new
// runtime built-in a type error here instead of silently disappearing from non-interactive runs.
const BUILT_INS_WITHOUT_HUMAN_INPUT = {
  shell_cmd: true,
  load_skill: true,
  ask_user_input: false,
  web_fetch: true,
  read_file: true,
  write_file: true,
  list_files: true,
  search_files: true,
  create_directory: true,
  path_exists: true,
} satisfies Record<BuiltInToolName, boolean>;

const SUPPORTED_PROVIDERS: Set<LLMProviderName> = new Set([
  'openai',
  'anthropic',
  'google',
  'azure',
  'xai',
  'openai-compatible',
  'ollama',
]);

const DEFAULT_MODELS: Partial<Record<LLMProviderName, string>> = {
  openai: 'gpt-5',
};

/**
 * @param {NodeJS.ProcessEnv} [environment]
 * @param {RuntimeAgentConfig} [agentConfig]
 */
export function resolveRuntimeSelection(environment: NodeJS.ProcessEnv = process.env, agentConfig?: RuntimeAgentConfig) {
  const config = agentConfig ?? {};
  const provider = String(config.provider ?? 'openai').trim().toLowerCase();
  const providerDefaultModel = provider === 'azure'
    ? String(environment.AZURE_OPENAI_DEPLOYMENT_NAME ?? '').trim()
    : DEFAULT_MODELS[provider as LLMProviderName];
  const model = String(
    config.model
    ?? providerDefaultModel
    ?? '',
  ).trim();

  return { provider, model };
}

/**
 * @param {{ reasoningEffort?: ReasoningEffort, toolPermission?: ToolPermission }} [agentConfig]
 */
function buildEnvironmentDefaults(agentConfig?: Pick<RuntimeAgentConfig, 'reasoningEffort' | 'toolPermission'>) {
  const config = agentConfig ?? {};
  const defaults: NonNullable<LLMEnvironmentOptions['defaults']> = {};

  if (config.reasoningEffort) {
    defaults.reasoningEffort = config.reasoningEffort;
  }

  if (config.toolPermission) {
    defaults.toolPermission = config.toolPermission;
  }

  return defaults;
}

/**
 * @param {{ reasoningEffort?: ReasoningEffort, toolPermission?: ToolPermission, abortSignal?: AbortSignal }} [agentConfig]
 */
function buildExecutionContext(agentConfig?: Pick<RuntimeAgentConfig, 'reasoningEffort' | 'toolPermission'> & { abortSignal?: AbortSignal }) {
  const config = agentConfig ?? {};
  const context: LLMToolExecutionContext = {
    workingDirectory: WORKSPACE_ROOT,
  };

  if (config.reasoningEffort) {
    context.reasoningEffort = config.reasoningEffort;
  }

  if (config.toolPermission) {
    context.toolPermission = config.toolPermission;
  }

  if (config.abortSignal) {
    context.abortSignal = config.abortSignal;
  }

  return context;
}

/**
 * @param {NodeJS.ProcessEnv} environment
 * @param {string} variableName
 */
function requireEnvironmentVariable(environment, variableName) {
  const value = String(environment[variableName] ?? '').trim();

  if (!value) {
    throw new Error(`Missing environment variable: ${variableName}`);
  }

  return value;
}

/**
 * @param {NodeJS.ProcessEnv} environment
 * @param {string[]} variableNames
 */
function requireAnyEnvironmentVariable(environment, variableNames) {
  for (const variableName of variableNames) {
    const value = String(environment[variableName] ?? '').trim();

    if (value) {
      return value;
    }
  }

  throw new Error(`Missing environment variable: ${variableNames[0]}`);
}

/**
 * @param {LLMProviderName} provider
 * @param {NodeJS.ProcessEnv} environment
 * @returns {ProviderConfig}
 */
function resolveProviderConfig(provider: LLMProviderName, environment: NodeJS.ProcessEnv): ProviderConfig {
  switch (provider) {
    case 'openai':
      return {
        apiKey: requireEnvironmentVariable(environment, 'OPENAI_API_KEY'),
      };
    case 'anthropic':
      return {
        apiKey: requireEnvironmentVariable(environment, 'ANTHROPIC_API_KEY'),
      };
    case 'google':
      return {
        apiKey: requireEnvironmentVariable(environment, 'GOOGLE_API_KEY'),
      };
    case 'xai':
      return {
        apiKey: requireEnvironmentVariable(environment, 'XAI_API_KEY'),
      };
    case 'openai-compatible':
      return {
        apiKey: requireEnvironmentVariable(environment, 'OPENAI_COMPATIBLE_API_KEY'),
        baseUrl: requireEnvironmentVariable(environment, 'OPENAI_COMPATIBLE_BASE_URL'),
      };
    case 'ollama':
      return {
        baseUrl: requireEnvironmentVariable(environment, 'OLLAMA_BASE_URL'),
      };
    case 'azure':
      return {
        apiKey: requireEnvironmentVariable(environment, 'AZURE_OPENAI_API_KEY'),
        resourceName: requireEnvironmentVariable(environment, 'AZURE_OPENAI_RESOURCE_NAME'),
        deployment: requireEnvironmentVariable(environment, 'AZURE_OPENAI_DEPLOYMENT_NAME'),
        ...(String(environment.AZURE_OPENAI_API_VERSION ?? '').trim()
          ? { apiVersion: String(environment.AZURE_OPENAI_API_VERSION).trim() }
          : {}),
      };
    default:
      throw new Error(`Unsupported LLM provider: ${provider}`);
  }
}

/**
 * @param {NodeJS.ProcessEnv} [environment]
 * @param {RuntimeAgentConfig} [agentConfig]
 * @returns {RuntimeSettings}
 */
export function validateRuntimeEnvironment(environment: NodeJS.ProcessEnv = process.env, agentConfig: RuntimeAgentConfig = {}): RuntimeSettings {
  const runtimeSelection = resolveRuntimeSelection(environment, agentConfig);
  const configuredProvider = runtimeSelection.provider;
  const normalizedProvider = configuredProvider.toLowerCase();

  if (!SUPPORTED_PROVIDERS.has(normalizedProvider as LLMProviderName)) {
    throw new Error(`Unsupported LLM provider: ${configuredProvider}`);
  }

  const provider = normalizedProvider as LLMProviderName;

  const providerConfig = resolveProviderConfig(provider, environment);
  const model = runtimeSelection.model || (
    provider === 'azure' && 'deployment' in providerConfig
      ? providerConfig.deployment
      : ''
  );

  if (!model) {
    throw new Error(`Missing LLM model. Set AGENT_CLI_MODEL in .env or pass --model for provider ${provider}.`);
  }

  const providers = {
    [provider]: providerConfig,
  } as LLMProviderConfigs;

  return {
    provider,
    model,
    providers,
  };
}

export function buildRuntimeSkillRoots() {
  return [
    ...(isGlobalSkillLoadingEnabled() ? GLOBAL_SKILLS_ROOTS : []),
    SKILLS_ROOT,
  ];
}

/**
 * @param {string} builtInSystemPrompt
 * @param {string | undefined} workspaceSystemPrompt
 * @param {Array<{ skillId: string, description?: string }>} skillInventory
 */
function buildBaseSystemMessages(builtInSystemPrompt, workspaceSystemPrompt, skillInventory) {
  const layers = [builtInSystemPrompt.trim()];

  if (String(workspaceSystemPrompt ?? '').trim()) {
    layers.push(String(workspaceSystemPrompt).trim());
  }

  const skillInventoryMessage = buildSkillInventoryMessage(skillInventory);

  if (skillInventoryMessage) {
    layers.push(skillInventoryMessage);
  }

  return [{
    role: 'system',
    content: layers.join('\n\n'),
  }];
}

const RUNTIME_CONTROL_TOOL_NAMES = new Set(['final_answer', 'need_user_input', 'blocked']);
const RUNTIME_HUMAN_INPUT_TOOL_NAME = 'ask_user_input';

function isSubstantiveTool(name: string): boolean {
  return name !== PLAN_TOOL_NAME && name !== 'load_skill'
    && name !== RUNTIME_HUMAN_INPUT_TOOL_NAME && !RUNTIME_CONTROL_TOOL_NAMES.has(name);
}
const REJECTED_TEXT_RESPONSE_PREFIX = 'Assistant response did not complete the task with required evidence:';
const PLAN_CONTINUATION_INSTRUCTION: LLMChatMessage = {
  role: 'system',
  content: 'The execution plan still has required steps. Continue with the next planned operation. Use update_plan to advance after matching evidence or to revise the remaining work. If you cannot continue, use final_answer to describe the partial result and what remains.',
};

/**
 * @param {unknown} value
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {unknown} raw
 * @param {string | undefined} fallbackType
 */
function extractModelResponseMetadata(raw: unknown, fallbackType: string | undefined) {
  if (!isRecord(raw)) {
    return fallbackType ? { type: fallbackType } : undefined;
  }

  const response = raw as Record<string, unknown>;
  const metadata: { type?: string; stopKind?: string; providerStopReason?: string; usage?: Record<string, unknown> } = {};

  if (typeof response.type === 'string' && response.type.trim()) {
    metadata.type = response.type;
  } else if (fallbackType) {
    metadata.type = fallbackType;
  }

  if (typeof response.stopKind === 'string' && response.stopKind.trim()) {
    metadata.stopKind = response.stopKind;
  }

  if (typeof response.providerStopReason === 'string' && response.providerStopReason.trim()) {
    metadata.providerStopReason = response.providerStopReason;
  }

  if (isRecord(response.usage)) {
    metadata.usage = response.usage;
  }

  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

/**
 * @param {((response: {
 *   type?: string,
 *   stopKind?: string,
 *   providerStopReason?: string,
 *   usage?: { inputTokens?: number, outputTokens?: number, totalTokens?: number },
 * }) => void) | undefined} onModelResponse
 * @param {unknown} raw
 * @param {string | undefined} fallbackType
 */
function emitModelResponse(onModelResponse, raw, fallbackType) {
  if (typeof onModelResponse !== 'function') {
    return;
  }

  const metadata = extractModelResponseMetadata(raw, fallbackType);
  if (metadata) {
    onModelResponse(metadata);
  }
}

/**
 * @param {unknown} result
 */
function serializeToolResult(result) {
  if (typeof result === 'string') {
    return result;
  }

  return JSON.stringify(result ?? null, null, 2);
}

/**
 * @param {unknown} content
 */
function parseSerializedToolResult(content) {
  if (typeof content !== 'string') {
    return content;
  }

  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/**
 * @param {any} toolCall
 */
function parseToolCallArguments(toolCall): Record<string, unknown> {
  const rawArguments = toolCall?.function?.arguments;

  if (typeof rawArguments !== 'string' || !rawArguments.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(rawArguments);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {unknown} toolCall
 */
function unresolvedToolCallName(toolCall) {
  if (!isRecord(toolCall)) {
    return 'unknown_tool';
  }

  const callable = isRecord(toolCall.function) ? toolCall.function : null;
  const name = callable && typeof callable.name === 'string' && callable.name.trim()
    ? callable.name.trim()
    : '';

  return name || 'unknown_tool';
}

/**
 * @param {{ status?: unknown, toolCalls?: unknown[] }} result
 */
export function assertCompletedChatTurn(result) {
  if (result?.status !== 'tool_calls') {
    return;
  }

  const toolNames = Array.isArray(result.toolCalls) && result.toolCalls.length > 0
    ? result.toolCalls.map(unresolvedToolCallName).join(', ')
    : 'unknown_tool';

  throw new Error(
    `LLM turn paused with unresolved tool calls: ${toolNames}. Host must handle these tool calls before completing the turn.`,
  );
}

/**
 * Selects the messages from a turn that form a conversation a provider will
 * accept as replayed history.
 *
 * A rejected turn ends with an assistant message whose `tool_calls` have no
 * matching `tool` result — that is why it was rejected. Persisting that orphan
 * would poison the chat: OpenAI and Anthropic both reject history in which an
 * assistant tool call has no result for every `tool_call_id`, so every later
 * turn in the chat would fail. Drop those fragments and keep everything else.
 *
 * @param {any[]} messages
 */
export function selectPersistableMessages(messages) {
  if (!Array.isArray(messages)) {
    return [];
  }

  const resolvedToolCallIds = new Set(
    messages
      .filter((message) => message?.role === 'tool' && message?.tool_call_id)
      .map((message) => message.tool_call_id),
  );

  const retainedToolCallIds = new Set();
  const retained = messages.filter((message) => {
    if (message?.role !== 'assistant' || !Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
      return true;
    }

    const hasUnresolvedToolCall = message.tool_calls.some(
      (toolCall) => !resolvedToolCallIds.has(toolCall?.id),
    );

    if (hasUnresolvedToolCall) {
      return false;
    }

    for (const toolCall of message.tool_calls) {
      retainedToolCallIds.add(toolCall?.id);
    }

    return true;
  });

  // Drop tool results whose assistant call was just removed.
  return retained.filter((message) => (
    message?.role !== 'tool' || retainedToolCallIds.has(message.tool_call_id)
  ));
}

/**
 * @param {unknown} error
 */
function extractRejectedTextResponse(error) {
  const message = String(error ?? '');

  if (!message.startsWith(REJECTED_TEXT_RESPONSE_PREFIX)) {
    return '';
  }

  return message.slice(REJECTED_TEXT_RESPONSE_PREFIX.length).trim();
}

/**
 * @param {any[]} messages
 * @param {number | undefined} historyMessageLimit
 */
function selectContextMessages(messages, historyMessageLimit) {
  if (typeof historyMessageLimit !== 'number' || !Number.isInteger(historyMessageLimit) || historyMessageLimit < 0) {
    return messages;
  }

  if (historyMessageLimit === 0) {
    return [];
  }

  return messages.slice(-historyMessageLimit);
}

/**
 * @param {any[]} runtimeMessages
 * @param {number} inputMessageCount
 */
function selectNewRuntimeMessages(runtimeMessages, inputMessageCount) {
  return runtimeMessages
    .slice(inputMessageCount)
    .filter((message) => message?.role !== 'system');
}

function withoutPlanMessages<T extends LLMChatMessage>(messages: T[]): T[] {
  const planCallIds = new Set<string>();
  const projected: T[] = [];

  for (const message of messages) {
    if (message?.role === 'assistant' && message.tool_calls?.some((call) => call.function?.name === PLAN_TOOL_NAME)) {
      const toolCalls = message.tool_calls.filter((call) => {
        if (call.function?.name !== PLAN_TOOL_NAME) return true;
        planCallIds.add(call.id);
        return false;
      });
      if (toolCalls.length) projected.push({ ...message, tool_calls: toolCalls });
    } else if (message?.role !== 'tool' || !planCallIds.has(message.tool_call_id ?? '')) {
      projected.push(message);
    }
  }
  return projected;
}

/**
 * @param {any[]} messages
 * @param {{
 *   onToolCall?: (toolCall: { id: string, name: string, arguments?: string }) => void,
 *   onToolResult?: (toolResult: { id: string, name: string, result: unknown, arguments?: string }) => void,
 * }} callbacks
 */
function emitCompletedToolEvents(messages, callbacks) {
  const toolCallsById = new Map();

  for (const message of messages) {
    if (message?.role !== 'assistant') {
      continue;
    }

    for (const toolCall of message.tool_calls ?? []) {
      const toolName = toolCall.function?.name ?? 'unknown_tool';
      if (RUNTIME_CONTROL_TOOL_NAMES.has(toolName)) {
        continue;
      }

      toolCallsById.set(toolCall.id, toolCall);
      callbacks.onToolCall?.({
        id: toolCall.id,
        name: toolName,
        arguments: toolCall.function?.arguments,
      });
    }
  }

  for (const message of messages) {
    if (message?.role !== 'tool' || !message.tool_call_id) {
      continue;
    }

    const toolCall = toolCallsById.get(message.tool_call_id);
    if (!toolCall) {
      continue;
    }

    callbacks.onToolResult?.({
      id: message.tool_call_id,
      name: toolCall.function?.name ?? 'unknown_tool',
      result: parseSerializedToolResult(message.content),
      arguments: toolCall.function?.arguments,
    });
  }
}

/**
 * @param {RunChatTurnParams} params
 */
export async function runChatTurn({
  chat,
  userMessage,
  stream = true,
  onStreamChunk,
  onModelResponse,
  onToolCall,
  onToolResult,
  onPlanUpdate,
  handleToolCall,
  humanInputAvailable = true,
  historyMessageLimit,
  builtInSystemPrompt,
  workspaceSystemPrompt,
  projectSystemPrompt,
  skillInventory,
  runtimeSkillRoots,
  approvalGate,
  agentConfig,
  abortSignal,
}: RunChatTurnParams): Promise<ChatTurnResult> {
  const runtimeAgentConfig: RuntimeAgentConfig = agentConfig ?? {};
  const runtimeSettings = validateRuntimeEnvironment(process.env, runtimeAgentConfig);
  const environmentDefaults = buildEnvironmentDefaults(runtimeAgentConfig);
  const executionContext = buildExecutionContext({
    ...runtimeAgentConfig,
    abortSignal,
  });
  const runtime = createRuntime({
    providers: runtimeSettings.providers,
    skillRoots: runtimeSkillRoots ?? buildRuntimeSkillRoots(),
    ...(Object.keys(environmentDefaults).length > 0 ? { defaults: environmentDefaults } : {}),
  });

  const pendingUserMessage = {
    role: 'user',
    content: userMessage,
    createdAt: new Date().toISOString(),
  };
  const contextMessages = selectContextMessages(chat.messages, historyMessageLimit);
  const systemMessages = buildBaseSystemMessages(
    builtInSystemPrompt,
    workspaceSystemPrompt ?? projectSystemPrompt,
    skillInventory,
  );
  const plan = onPlanUpdate ? new TurnPlan(onPlanUpdate, (target) => resolvePath(WORKSPACE_ROOT, target)) : undefined;

  try {
    const persistedMessages = [...chat.messages, pendingUserMessage];
    const publicMessages = () => plan ? withoutPlanMessages(persistedMessages) : persistedMessages;
    const toolStartTimes = new Map();
    const emittedToolCallIds = new Set();
    let previousBatch = new Set<string>();
    let finalText = '';
    let streamedAssistantText = '';
    let fallbackRejectedText = '';
    let failureError: string | null = null;
    let turnCancellation: ChatTurnCancellation | null = null;
    let pendingToolCalls: any[] = [];
    let lastResponseWasText = false;
    let planContinuation: LLMChatMessage[] | undefined;

    const completionOptions: LLMRuntimeCompleteOptions = {
      environment: runtime,
      // Like Claude Code and Codex, a plain reply (no tool calls) ends the turn and is the output.
      defaultTextResponseMode: 'final_text',
      ...(humanInputAvailable ? {} : { builtIns: BUILT_INS_WITHOUT_HUMAN_INPUT }),
      provider: runtimeSettings.provider,
      model: runtimeSettings.model,
      messages: [...systemMessages, ...contextMessages, pendingUserMessage],
      context: { ...executionContext, ...(abortSignal ? { abortSignal } : {}) },
      ...(typeof runtimeAgentConfig.temperature === 'number' ? { temperature: runtimeAgentConfig.temperature } : {}),
      ...(typeof runtimeAgentConfig.maxTokens === 'number' ? { maxTokens: runtimeAgentConfig.maxTokens } : {}),
      ...(typeof runtimeAgentConfig.maxToolTurns === 'number' ? { maxConsecutiveToolTurns: runtimeAgentConfig.maxToolTurns } : {}),
      ...(runtimeAgentConfig.webSearch !== undefined ? { webSearch: runtimeAgentConfig.webSearch } : {}),
      ...(plan ? {
        extraTools: [plan.tool()],
        onCompletedModelBoundary: ({ requestMessages, response }) => {
          lastResponseWasText = response.type === 'text';
          if (plan.exists && previousBatch.size) {
            // Runtime preflight failures arrive as settled results, even when
            // complete() never invokes the executor for the rejected batch.
            for (let index = requestMessages.length - 1; index >= 0; index--) {
              const message = requestMessages[index];
              if (message.role === 'assistant' || message.role === 'user') break;
              if (message.role !== 'tool' || !previousBatch.has(message.tool_call_id ?? '')) continue;
              const failure = describeToolFailureArtifact(message.content);
              if (failure) plan.noteFailure(failure);
            }
          }

          const calls = response.toolCalls ?? [];
          previousBatch = new Set(calls.filter((call) => isSubstantiveTool(call.function.name)).map((call) => call.id));
          if (response.stopKind !== 'length' && calls.length > 1
            && (plan.exists || calls.some((call) => call.function.name === PLAN_TOOL_NAME))
            && calls.some((call) => call.function.name === RUNTIME_HUMAN_INPUT_TOOL_NAME)) {
            throw new Error('Ask for clarification in a separate tool call.');
          }
        },
      } : {}),
      onToolApproval: async ({ toolCall, toolName, parsedArguments }) => {
        if ((plan && toolName === PLAN_TOOL_NAME) || executionContext.toolPermission !== 'ask') {
          return { decision: 'approve' };
        }
        if (typeof approvalGate?.requestApproval !== 'function') {
          return {
            decision: 'cancel',
            reason: 'dismissed',
            message: `Tool execution denied: approval is unavailable for ${toolName}.`,
          };
        }
        return approvalGate.requestApproval({
          toolCallId: toolCall.id,
          toolName,
          arguments: parsedArguments,
        });
      },
      ...(plan || typeof handleToolCall === 'function'
        ? {
          onToolCall: async ({ toolCall, toolName, parsedArguments, context, executeDefault }) => {
            if (plan && toolName === PLAN_TOOL_NAME) return { handled: false };
            if (typeof onToolCall === 'function' && !emittedToolCallIds.has(toolCall.id)) {
              emittedToolCallIds.add(toolCall.id);
              toolStartTimes.set(toolCall.id, Date.now());
              onToolCall({
                id: toolCall.id,
                name: toolName,
                arguments: toolCall.function?.arguments,
              });
            }
            const handlerResult = await handleToolCall?.({
              toolCall,
              toolName,
              arguments: toolCall.function?.arguments,
              parsedArguments,
              context,
              executeDefault,
            });
            if (plan && isSubstantiveTool(toolName)) {
              const result = handlerResult?.handled ? handlerResult.result : await executeDefault();
              plan.observeTool(toolName, parsedArguments, result);
              return { handled: true, result };
            }
            return handlerResult?.handled
              ? { handled: true, result: handlerResult.result }
              : { handled: false };
          },
        }
        : {}),
    };

    let resumeMessages: LLMChatMessage[] = completionOptions.messages;

    const handleCompletedOutput = (output: string, messages: LLMChatMessage[]): LLMChatMessage[] => {
      const decision = lastResponseWasText ? plan?.resolvePlainCompletion() : undefined;
      if (decision !== 'retry' && decision !== 'unfinished') {
        finalText = output;
        return messages;
      }

      // The runtime appends the plain-text candidate as the last assistant message.
      // Keep the draft in this turn's retry context and omit it from saved history.
      if (decision === 'retry') {
        planContinuation = [...messages.filter((message) => message !== PLAN_CONTINUATION_INSTRUCTION), PLAN_CONTINUATION_INSTRUCTION];
      } else {
        plan?.settle('unfinished');
        finalText = 'The plan still has unfinished work.';
      }
      return messages.slice(0, -1);
    };

    const handlePendingToolCalls = async (): Promise<boolean> => {
      if (pendingToolCalls.length === 0 || typeof handleToolCall !== 'function') {
        return false;
      }

      const toolMessages: LLMChatMessage[] = [];

      for (const toolCall of pendingToolCalls) {
        const toolName = toolCall.function?.name ?? 'unknown_tool';
        const parsedArguments = parseToolCallArguments(toolCall);
        const startedAt = Date.now();

        if (typeof onToolCall === 'function' && !emittedToolCallIds.has(toolCall.id)) {
          emittedToolCallIds.add(toolCall.id);
          toolStartTimes.set(toolCall.id, startedAt);
          onToolCall({
            id: toolCall.id,
            name: toolName,
            arguments: toolCall.function?.arguments,
          });
        }

        if (toolName === RUNTIME_HUMAN_INPUT_TOOL_NAME) plan?.waitForInput(true);
        const handlerResult = await handleToolCall({
          toolCall,
          toolName,
          arguments: toolCall.function?.arguments,
          parsedArguments,
          context: {
            ...executionContext,
            // `LLMToolExecutionContext.messages` is declared as loose records; the
            // values are unchanged, only their static type is widened.
            messages: [...resumeMessages, ...toolMessages] as unknown as Array<Record<string, unknown>>,
          },
          executeDefault: async () => ({
            ok: false,
            status: 'unhandled',
            message: `Tool "${toolName}" is host-owned and has no default executor.`,
          }),
        });

        if (toolName === RUNTIME_HUMAN_INPUT_TOOL_NAME) {
          const pendingHumanInput: PendingHumanInput = {
            toolCallId: toolCall.id,
            toolName,
            request: parsedArguments,
          };
          const outcome = handlerResult?.handled
            ? normalizeAskUserInputOutcome(pendingHumanInput, handlerResult.result)
            : {
              status: 'cancelled' as const,
              reason: 'invalid' as const,
              message: 'ask_user_input request was invalid or could not be rendered.',
            };

          if (outcome.status === 'cancelled') {
            turnCancellation = {
              kind: 'human_input',
              reason: outcome.reason,
              toolCallId: toolCall.id,
              toolName,
              ...(outcome.message ? { message: outcome.message } : {}),
            };
            return false;
          }

          plan?.waitForInput(false);
          const toolMessage = createAskUserInputResult(pendingHumanInput, outcome);
          toolMessages.push(toolMessage);

          if (typeof onToolResult === 'function') {
            onToolResult({
              id: toolCall.id,
              name: toolName,
              result: outcome,
              arguments: toolCall.function?.arguments,
              durationMs: Date.now() - startedAt,
            });
          }

          persistedMessages.push({
            ...toolMessage,
            createdAt: new Date().toISOString(),
          });
          continue;
        }

        if (!handlerResult?.handled) {
          return false;
        }

        const resultValue = handlerResult.result;
        const toolMessage = {
          role: 'tool',
          tool_call_id: toolCall.id,
          content: serializeToolResult(resultValue),
        } satisfies LLMChatMessage;
        toolMessages.push(toolMessage);

        if (typeof onToolResult === 'function') {
          onToolResult({
            id: toolCall.id,
            name: toolName,
            result: resultValue,
            arguments: toolCall.function?.arguments,
            durationMs: Date.now() - startedAt,
          });
        }

        persistedMessages.push({
          ...toolMessage,
          createdAt: new Date().toISOString(),
        });
      }

      completionOptions.messages = [...resumeMessages, ...toolMessages];
      previousBatch.clear();
      pendingToolCalls = [];
      return true;
    };

    while (true) {
      pendingToolCalls = [];
      resumeMessages = completionOptions.messages;
      lastResponseWasText = false;
      planContinuation = undefined;

      if (!stream) {
        const completionResult = await complete(completionOptions);
        emitModelResponse(onModelResponse, completionResult.raw, undefined);
        resumeMessages = completionResult.messages ?? completionOptions.messages;
        let messagesToPersist = resumeMessages;

        if (completionResult.status === 'failed') {
          const rejectedText = extractRejectedTextResponse(completionResult.error);
          if (rejectedText) {
            finalText = rejectedText;
          } else {
            failureError = String(completionResult.error || 'LLM turn failed.');
          }
        } else if (completionResult.status === 'tool_calls') {
          pendingToolCalls = completionResult.toolCalls ?? [];
        } else if (completionResult.status === 'cancelled') {
          if (completionResult.cancellation) {
            turnCancellation = completionResult.cancellation;
          } else {
            failureError = 'LLM turn was cancelled without cancellation metadata.';
          }
        } else if (completionResult.status === 'completed' && typeof completionResult.output === 'string') {
          messagesToPersist = handleCompletedOutput(completionResult.output, resumeMessages);
        } else {
          failureError = `LLM turn failed with status ${completionResult.status}.`;
        }

        const newMessages = selectNewRuntimeMessages(
          messagesToPersist,
          completionOptions.messages.length,
        );
        const runtimeMessages = plan ? withoutPlanMessages(newMessages) : newMessages;
        emitCompletedToolEvents(runtimeMessages, { onToolCall, onToolResult });
        for (const message of runtimeMessages) {
          for (const toolCall of message?.role === 'assistant' ? message.tool_calls ?? [] : []) {
            emittedToolCallIds.add(toolCall.id);
          }
          persistedMessages.push({
            ...message,
            createdAt: new Date().toISOString(),
          });
        }

        if (finalText.trim() && !runtimeMessages.some((message) => (
          message?.role === 'assistant' && String(message.content ?? '') === finalText
        ))) {
          persistedMessages.push({
            role: 'assistant',
            content: finalText,
            createdAt: new Date().toISOString(),
          });
        }
      }

      if (stream) {
        for await (const event of streamComplete(completionOptions)) {
          switch (event.type) {
            case 'text_delta':
              break;
            case 'reasoning_delta':
              if (typeof onStreamChunk === 'function') {
                onStreamChunk({ reasoningContent: event.delta });
              }
              break;
            case 'answer_delta':
              // llm-runtime emits this only after accepting the final answer.
              // Print settled progress before either terminal stream writes it.
              plan?.settle('completed');
              streamedAssistantText += event.delta;
              if (typeof onStreamChunk === 'function') {
                onStreamChunk({ content: event.delta });
              }
              break;
            case 'assistant_message':
              emitModelResponse(
                onModelResponse,
                undefined,
                event.message.tool_calls?.length ? 'tool_calls' : 'text',
              );
              if (event.message.tool_calls?.length) {
                persistedMessages.push({
                  ...event.message,
                  createdAt: new Date().toISOString(),
                });
              }
              break;
            case 'tool_start':
              if (plan && event.toolCall.function.name === PLAN_TOOL_NAME) break;
              toolStartTimes.set(event.toolCall.id, Date.now());
              if (typeof onToolCall === 'function' && !emittedToolCallIds.has(event.toolCall.id)) {
                emittedToolCallIds.add(event.toolCall.id);
                onToolCall({
                  id: event.toolCall.id,
                  name: event.toolCall.function?.name ?? 'unknown_tool',
                  arguments: event.toolCall.function?.arguments,
                });
              }
              break;
            case 'tool_result':
            case 'tool_error': {
              const resultValue = event.type === 'tool_result' ? event.result : { error: event.error };
              const toolName = event.toolCall.function?.name ?? 'unknown_tool';
              if (plan && toolName === PLAN_TOOL_NAME) break;
              const startedAt = toolStartTimes.get(event.toolCall.id);
              if (typeof onToolResult === 'function') {
                onToolResult({
                  id: event.toolCall.id,
                  name: toolName,
                  result: resultValue,
                  arguments: event.toolCall.function?.arguments,
                  ...(typeof startedAt === 'number' ? { durationMs: Date.now() - startedAt } : {}),
                });
              }
              persistedMessages.push({
                role: 'tool',
                tool_call_id: event.toolCall.id,
                content: serializeToolResult(resultValue),
                createdAt: new Date().toISOString(),
              });
              break;
            }
            case 'completed':
              emitModelResponse(onModelResponse, event.result.raw, undefined);
              if (event.result.status === 'completed' && typeof event.result.output === 'string') {
                handleCompletedOutput(event.result.output, event.result.messages);
                if (planContinuation) break;
                plan?.settle('completed');
                if (typeof onStreamChunk === 'function') {
                  const remainingFinalText = finalText.startsWith(streamedAssistantText)
                    ? finalText.slice(streamedAssistantText.length)
                    : (streamedAssistantText ? '' : finalText);
                  if (remainingFinalText) {
                    streamedAssistantText += remainingFinalText;
                    onStreamChunk({ content: remainingFinalText });
                  }
                }
                persistedMessages.push({
                  role: 'assistant',
                  content: finalText,
                  createdAt: new Date().toISOString(),
                });
              }
              break;
            case 'tool_calls': {
              emitModelResponse(onModelResponse, event.result.raw, undefined);
              pendingToolCalls = event.result.toolCalls ?? [];
              resumeMessages = event.result.messages ?? resumeMessages;
              for (const toolCall of pendingToolCalls) {
                if (typeof onToolCall === 'function' && !emittedToolCallIds.has(toolCall.id)) {
                  emittedToolCallIds.add(toolCall.id);
                  onToolCall({
                    id: toolCall.id,
                    name: toolCall.function?.name ?? 'unknown_tool',
                    arguments: toolCall.function?.arguments,
                  });
                }
              }
              break;
            }
            case 'cancelled':
              emitModelResponse(onModelResponse, event.result.raw, undefined);
              if (event.result.cancellation) {
                turnCancellation = event.result.cancellation;
              } else {
                failureError = 'LLM turn was cancelled without cancellation metadata.';
              }
              break;
            case 'failed':
              emitModelResponse(onModelResponse, event.result.raw, undefined);
              {
                const rejectedText = extractRejectedTextResponse(event.result.error);
                if (rejectedText) {
                  fallbackRejectedText = rejectedText;
                } else {
                  failureError = String(event.result.error || `LLM turn failed with status ${event.result.status}.`);
                }
              }
              break;
            default:
              break;
          }
        }
      }

      if (planContinuation) {
        completionOptions.messages = planContinuation;
        continue;
      }

      if (failureError || turnCancellation || pendingToolCalls.length === 0) {
        break;
      }

      if (!await handlePendingToolCalls()) {
        break;
      }
    }

    if (!turnCancellation && !finalText.trim() && fallbackRejectedText) {
      plan?.settle('unfinished');
      finalText = fallbackRejectedText;
      if (typeof onStreamChunk === 'function' && !streamedAssistantText) {
        streamedAssistantText = fallbackRejectedText;
        onStreamChunk({ content: fallbackRejectedText });
      }
      persistedMessages.push({
        role: 'assistant',
        content: fallbackRejectedText,
        createdAt: new Date().toISOString(),
      });
    }

    if (failureError) {
      throw new Error(failureError);
    }

    if (turnCancellation) {
      plan?.settle('stopped', turnCancellation.kind === 'tool_approval'
        ? 'Tool approval did not go through.'
        : 'The requested input was not supplied.');
      return {
        status: 'cancelled',
        cancellation: turnCancellation,
        assistantText: '',
        messages: publicMessages(),
      };
    }

    if (pendingToolCalls.length > 0) {
      return {
        status: 'tool_calls',
        toolCalls: pendingToolCalls,
        assistantText: finalText.trim(),
        messages: publicMessages(),
      };
    }

    if (!finalText.trim()) {
      throw new Error('LLM turn ended without a final text response.');
    }

    plan?.settle('completed');
    return {
      status: 'completed',
      assistantText: finalText.trim(),
      messages: publicMessages(),
    };
  } finally {
    plan?.settle(abortSignal?.aborted ? 'stopped' : 'unfinished');
    await runtime.dispose();
  }
}
