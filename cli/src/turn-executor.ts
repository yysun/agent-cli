/**
 * Agent CLI Turn Executor
 *
 * Purpose:
 * - Connect CLI I/O to streamed runtime events and persisted chat updates.
 *
 * Key features:
 * - Streams assistant text to stdout while keeping diagnostics on stderr.
 * - Persists completed chats and optional stream-trace events.
 * - Yields the live status line to prompts, plan updates and verbose tool diagnostics.
 * - Supplies the terminal tool-approval gate used when tool permission is `ask`.
 *
 * Recent changes:
 * - 2026-07-28: Treated 0.7 runtime cancellation as a clean terminal CLI outcome.
 * - 2026-07-27: Persisted a rejected turn's sanitized transcript before reporting the rejection.
 * - 2026-07-27: Supplied a CLI approval gate so `ask` tool permission prompts instead of auto-approving.
 * - 2026-07-27: Treated an unset `pastMessages` as full history instead of truncating to zero messages.
 * - 2026-06-10: Reject unresolved host-owned tool calls before persisting a completed CLI turn.
 * - 2026-05-28: Restored pending dots after verbose continuation diagnostics while waiting for assistant text.
 * - 2026-05-26: Removed agent-id-specific persisted runtime config and chat persistence.
 * - 2026-05-23: Renamed from agent-runtime to clarify this is the CLI turn executor.
 * - 2026-05-23: Renamed root prompt option from project to workspace terminology.
 * - 2026-05-16: Added structured verbose tool-call and tool-result rendering.
 * - 2026-05-23: Added TTY pending animation and ask_user_input terminal prompts.
 */
import { loadPersistedRuntimeConfig } from '../../core/agent-config.js';
import { getBuiltInSystemPrompt } from '../../core/agent-files.js';
import {
  persistCompletedChat,
  persistStreamTraceEvents,
} from '../../core/chat-store.js';
import { assertCompletedChatTurn, runChatTurn, selectPersistableMessages } from '../../core/agent-runtime.js';
import { PLAN_STATUS_LABELS, STEP_STATUS_LABELS } from '../../core/turn-plan.js';
import type { TurnPlanSnapshot } from '../../core/turn-plan.js';
import {
  collectHumanInputAnswer,
  type HumanInputPrompt,
  isHumanInputToolName,
  parseHumanInputRequest,
} from './human-input-ui.js';
import { CompletedActivity } from './completed-activity.js';
import { createPendingDisplay } from './pending-display.js';
import { createCliApprovalGate } from './tool-approval-ui.js';
import {
  escapeControls,
  formatModelResponseDiagnostic,
  formatToolCallDiagnostic,
  renderToolResult,
  summarizeToolResult,
} from './tool-trace-renderer.js';
import type { CliIo } from './terminal-io.js';
import { createVerboseDisplay } from './verbose-display.js';
import type { LLMRuntimeToolApprovalResponse } from 'llm-runtime';

export type { CliIo, WritableSink } from './terminal-io.js';

export interface SkillInventoryItem {
  skillId: string;
  description?: string;
}

export interface PersistedMessage extends Record<string, unknown> {
  role?: string;
  content?: string;
  createdAt?: string;
}

export interface PersistedChat {
  id: string;
  messages: PersistedMessage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ApprovalGate {
  requestApproval?: (
    request: Record<string, unknown>,
  ) => Promise<LLMRuntimeToolApprovalResponse> | LLMRuntimeToolApprovalResponse;
}

export interface StreamTraceEvent {
  type: string;
  text: string;
  createdAt: string;
  stopKind?: string;
  finishReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

export interface ResolveEffectiveAgentConfigOptions {
  optionAgentConfig?: Record<string, unknown>;
  runtimeOverrides?: Record<string, unknown>;
}

export interface CreateTurnExecutorOptions {
  io: CliIo;
  verbose: boolean;
  streamOff: boolean;
  agentConfig: Record<string, unknown>;
  workspaceSystemPrompt?: string;
  projectSystemPrompt?: string;
  skillInventory: SkillInventoryItem[];
}

export interface ExecuteTurnParams {
  chat: PersistedChat;
  message: string;
  approvalGate?: ApprovalGate;
  abortSignal?: AbortSignal;
  onAssistantChunk?: (chunkText: string) => Promise<void> | void;
  inputPrompt?: HumanInputPrompt;
}

function shouldHoldPotentialHumanInputPrompt(text: string): boolean {
  const normalized = text.replace(/\s+/g, ' ').trimStart().toLowerCase();
  if (!normalized) {
    return false;
  }

  const promptPrefixes = [
    'please select',
    'select',
    'please choose',
    'choose',
    'reply with',
    'answer with',
  ];

  return promptPrefixes.some((prefix) => (
    prefix.startsWith(normalized) || normalized.startsWith(prefix)
  ));
}

function normalizeStreamTraceUsage(value: unknown): StreamTraceEvent['usage'] {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const usage = value as Record<string, unknown>;
  const normalizedUsage: NonNullable<StreamTraceEvent['usage']> = {};

  for (const key of ['inputTokens', 'outputTokens', 'totalTokens'] as const) {
    if (typeof usage[key] === 'number' && Number.isFinite(usage[key])) {
      normalizedUsage[key] = usage[key];
    }
  }

  return Object.keys(normalizedUsage).length > 0 ? normalizedUsage : undefined;
}

function isToolContinuationModelResponse(response: {
  stopKind?: unknown;
  providerStopReason?: unknown;
}): boolean {
  const stopKind = typeof response.stopKind === 'string' ? response.stopKind.toLowerCase() : '';
  const finishReason = typeof response.providerStopReason === 'string' ? response.providerStopReason.toLowerCase() : '';

  return stopKind.includes('tool') || finishReason.includes('tool');
}

function toolDisplayKey(toolEvent: { id?: unknown; name?: unknown; arguments?: unknown }): string {
  return typeof toolEvent.id === 'string' && toolEvent.id.trim()
    ? toolEvent.id
    : `${String(toolEvent.name ?? 'unknown_tool')}\u0000${String(toolEvent.arguments ?? '')}`;
}

export async function resolveEffectiveAgentConfig(
  options: ResolveEffectiveAgentConfigOptions = {},
): Promise<Record<string, unknown>> {
  const persistedAgentConfig = loadPersistedRuntimeConfig();
  const baseAgentConfig = {
    ...persistedAgentConfig,
    ...(options.optionAgentConfig ?? {}),
  };

  return {
    ...baseAgentConfig,
    ...(options.runtimeOverrides ?? {}),
  };
}

export function createTurnExecutor(options: CreateTurnExecutorOptions) {
  const builtInSystemPrompt = getBuiltInSystemPrompt();
  const stderr = options.io.stderr ?? process.stderr;

  return async function executeTurn({
    chat,
    message,
    approvalGate,
    abortSignal,
    onAssistantChunk,
    inputPrompt,
  }: ExecuteTurnParams) {
    const streamTraceEnabled = options.agentConfig.streamTrace === true;
    const streamTraceEvents: StreamTraceEvent[] = [];
    const pendingTextTraceEvents: StreamTraceEvent[] = [];
    const displayedVerboseToolCallIds = new Set<string>();
    let lastStreamType: string | null = null;
    let heldAssistantText = '';
    let previousPlan: TurnPlanSnapshot | undefined;
    const pendingDisplay = createPendingDisplay(options.io.stdout);
    const verboseDisplay = createVerboseDisplay({
      stdout: options.io.stdout,
      stderr,
      clearPending: () => pendingDisplay.clear(),
      enabled: options.verbose,
    });
    // An unset limit means "send the whole conversation". Only an explicitly
    // configured non-negative integer truncates history; `0` still means none.
    const configuredPastMessages = options.agentConfig.pastMessages;
    const historyMessageLimit = typeof configuredPastMessages === 'number'
      && Number.isInteger(configuredPastMessages)
      && configuredPastMessages >= 0
      ? configuredPastMessages
      : undefined;

    function writeAssistantText(text: string): void {
      pendingDisplay.writeText(text);
      verboseDisplay.noteAssistantText(text);
      void onAssistantChunk?.(text);
    }

    function flushHeldAssistantText(): void {
      if (!heldAssistantText) {
        return;
      }

      pendingDisplay.clear();
      verboseDisplay.beforeAssistantText(lastStreamType);
      writeAssistantText(heldAssistantText);
      heldAssistantText = '';
    }

    function annotatePendingTextTraceEvents(response: {
      stopKind?: unknown;
      providerStopReason?: unknown;
      usage?: unknown;
    }): void {
      if (pendingTextTraceEvents.length === 0) {
        return;
      }

      const stopKind = typeof response.stopKind === 'string' && response.stopKind.trim()
        ? response.stopKind
        : undefined;
      const finishReason = typeof response.providerStopReason === 'string' && response.providerStopReason.trim()
        ? response.providerStopReason
        : undefined;
      const usage = normalizeStreamTraceUsage(response.usage);

      for (const event of pendingTextTraceEvents) {
        if (stopKind) {
          event.stopKind = stopKind;
        }

        if (finishReason) {
          event.finishReason = finishReason;
        }

        if (usage) {
          event.usage = usage;
        }
      }

      pendingTextTraceEvents.length = 0;
    }

    const trackActivity = !options.streamOff && options.io.stdout.isTTY;
    let batch: CompletedActivity | undefined;
    let completed: CompletedActivity | undefined;
    let toolResults = 0;
    function showProgress(tool?: string): void {
      if (options.streamOff) return;
      const steps = previousPlan?.steps ?? [];
      const current = steps.findIndex(step => step.status === 'working');
      pendingDisplay.start({
        tool,
        tools: toolResults,
        completed,
        step: current >= 0 ? `Step ${current + 1}/${steps.length}` : undefined,
        verboseCall: options.verbose && stderr.isTTY && tool !== undefined,
      });
    }

    // Core only consults the gate when tool permission resolves to `ask`, so
    // building one unconditionally does not add prompts to `auto` or `read`.
    const effectiveApprovalGate = approvalGate ?? createCliApprovalGate({
      prompt: inputPrompt,
      output: options.verbose ? stderr : options.io.stdout,
      beforePrompt: () => {
        // Unlike a human-input prompt, held text here is ordinary assistant
        // output that still belongs in the transcript, so flush rather than drop.
        flushHeldAssistantText();
        pendingDisplay.clear();
      },
      afterPrompt: () => {
        pendingDisplay.noteExternalOutput();
        showProgress();
      },
    });

    try {
      showProgress();

      const turnResult = await runChatTurn({
        chat,
        userMessage: message,
        stream: !options.streamOff,
        approvalGate: effectiveApprovalGate,
        abortSignal,
        onPlanUpdate: (plan) => {
          pendingDisplay.clear();
          const lines: string[] = [];
          if (plan.status !== previousPlan?.status) lines.push(PLAN_STATUS_LABELS[plan.status]);
          if (plan.reason && plan.reason !== previousPlan?.reason) lines.push(plan.reason);
          // Each update replaces the list; reprint it whole when steps were added, removed or renamed.
          const reshaped = plan.steps.length !== previousPlan?.steps.length
            || plan.steps.some((step, index) => step.label !== previousPlan?.steps[index]?.label);
          plan.steps.forEach((step, index) => {
            const previous = previousPlan?.steps[index];
            if (!reshaped && step.status === previous?.status && step.detail === previous.detail) return;
            const detail = step.detail ? ` · ${step.detail}` : '';
            lines.push(`  ${index + 1}. ${step.label} [${STEP_STATUS_LABELS[step.status]}]${detail}`);
          });
          if (lines.length) stderr.write(`${lines.join('\n')}\n`);
          previousPlan = plan;
          if (plan.status === 'running') showProgress();
        },
        onStreamChunk: options.streamOff
          ? undefined
          : async (chunk) => {
            const reasoningText = [
              chunk.reasoningContent,
              chunk.reasoning,
              chunk.reasoningText,
              chunk.thinking,
            ].find((value) => typeof value === 'string' && value.length > 0);
            const streamErrors = [
              ...(Array.isArray(chunk.errors) ? chunk.errors : []),
              ...(chunk.error ? [chunk.error] : []),
            ];

            for (const warning of chunk.warnings ?? []) {
              const warningText = String(
                warning && typeof warning === 'object' && 'message' in warning
                  ? warning.message
                  : JSON.stringify(warning ?? null),
              );

              if (options.verbose) {
                pendingDisplay.clear();
                const diagnostic = `warning: ${warningText}\n`;
                verboseDisplay.writeDiagnostic(diagnostic, 'warning');
                showProgress();
              }

              if (streamTraceEnabled) {
                streamTraceEvents.push({
                  type: 'warning',
                  text: warningText,
                  createdAt: new Date().toISOString(),
                });
              }

              lastStreamType = 'warning';
            }

            for (const streamError of streamErrors) {
              const errorText = String(
                streamError && typeof streamError === 'object' && 'message' in streamError
                  ? streamError.message
                  : JSON.stringify(streamError ?? null),
              );

              if (options.verbose) {
                pendingDisplay.clear();
                const diagnostic = `error: ${errorText}\n`;
                verboseDisplay.writeDiagnostic(diagnostic, 'error');
                showProgress();
              }

              if (streamTraceEnabled) {
                streamTraceEvents.push({
                  type: 'error',
                  text: errorText,
                  createdAt: new Date().toISOString(),
                });
              }

              lastStreamType = 'error';
            }

            if (reasoningText) {
              if (options.verbose) {
                verboseDisplay.writeReasoning(reasoningText, lastStreamType);
                lastStreamType = 'reasoning';
              }

              if (streamTraceEnabled) {
                streamTraceEvents.push({
                  type: 'reasoning',
                  text: reasoningText,
                  createdAt: new Date().toISOString(),
                });
              }

              if (!options.verbose) {
                lastStreamType = 'reasoning';
              }
            }

            if (chunk.content) {
              const closedReasoning = verboseDisplay.closeReasoning();
              if (!closedReasoning) {
                pendingDisplay.clear();
                verboseDisplay.beforeAssistantText(lastStreamType);
              }

              if (heldAssistantText || shouldHoldPotentialHumanInputPrompt(chunk.content)) {
                heldAssistantText += chunk.content;
              } else {
                writeAssistantText(chunk.content);
              }

              if (streamTraceEnabled) {
                const textTraceEvent: StreamTraceEvent = {
                  type: 'text',
                  text: chunk.content,
                  createdAt: new Date().toISOString(),
                };

                streamTraceEvents.push(textTraceEvent);
                pendingTextTraceEvents.push(textTraceEvent);
              }

              lastStreamType = 'text';
            }
          },
        onModelStart: () => {
          // Tool starts may race the previous result. Publish only at the
          // ordered stream boundary, and keep the last batch through plan updates.
          if (!batch) return;
          completed = batch;
          batch = undefined;
          showProgress();
        },
        onModelResponse: (response: { stopKind?: unknown; providerStopReason?: unknown; usage?: unknown }) => {
            if (streamTraceEnabled) {
              annotatePendingTextTraceEvents(response);
            }

            if (options.verbose) {
              // A queued assistant message can arrive after the tool has started.
              // Only interrupt its live row when we actually write a diagnostic.
              const diagnostic = formatModelResponseDiagnostic(response);
              if (diagnostic) {
                pendingDisplay.clear();
                verboseDisplay.writeDiagnostic(diagnostic, 'model_response');
                lastStreamType = 'model_response';
              }
            }
            if (isToolContinuationModelResponse(response)) showProgress();
          },
        onToolCall: (toolCall) => {
            const humanInputRequest = parseHumanInputRequest(
              toolCall.name,
              toolCall.arguments,
              toolCall.id,
            );
            const humanInputToolCall = isHumanInputToolName(toolCall.name);

            if (humanInputRequest) {
              heldAssistantText = '';
            } else {
              flushHeldAssistantText();
            }

            pendingDisplay.clear();

            if (options.verbose) {
              const displayKey = toolDisplayKey(toolCall);
              if (!displayedVerboseToolCallIds.has(displayKey)) {
                displayedVerboseToolCallIds.add(displayKey);
                const diagnostic = formatToolCallDiagnostic(toolCall);
                const displayDiagnostic = humanInputToolCall ? `${diagnostic}\n\n` : diagnostic;
                verboseDisplay.writeDiagnostic(displayDiagnostic, 'tool_call');
              }
            }

            if (streamTraceEnabled) {
              streamTraceEvents.push({
                type: 'tool',
                text: toolCall.arguments ? `${toolCall.name} ${toolCall.arguments}` : toolCall.name,
                createdAt: new Date().toISOString(),
              });
            }

            if (!humanInputToolCall) {
              completed = undefined;
              showProgress(toolCall.name);
            }
            lastStreamType = 'tool_call';
          },
        onToolResult: (toolResult) => {
            if (!trackActivity && !options.verbose) return;
            const view = summarizeToolResult(toolResult.name, toolResult.result, toolResult.durationMs, toolResult.arguments);
            if (options.verbose) {
              const hadToolRow = pendingDisplay.clear() === 'verbose-tool';
              const displayKey = toolDisplayKey(toolResult);
              if (!displayedVerboseToolCallIds.has(displayKey)) {
                displayedVerboseToolCallIds.add(displayKey);
                verboseDisplay.writeDiagnostic(formatToolCallDiagnostic(toolResult), 'tool_call');
              }
              const diagnostic = renderToolResult(view, 'default');
              // A slow verbose call already moved to the result line.
              verboseDisplay.writeDiagnostic(hadToolRow ? diagnostic.replace(/^\n/u, '') : diagnostic, 'tool_result');
            }
            if (trackActivity && !isHumanInputToolName(toolResult.name)) {
              toolResults++;
              (batch ??= new CompletedActivity()).add(view);
            }
            showProgress();
            lastStreamType = 'tool_result';
          },
        historyMessageLimit,
        humanInputAvailable: Boolean(inputPrompt),
        handleToolCall: async ({ toolCall, toolName, arguments: toolArguments }) => {
          const request = parseHumanInputRequest(toolName, toolArguments, toolCall.id);
          if (!request) {
            return { handled: false };
          }

          heldAssistantText = '';
          pendingDisplay.clear();
          const humanInputOutput = options.verbose ? stderr : options.io.stdout;
          const result = await collectHumanInputAnswer(request, inputPrompt, humanInputOutput);
          pendingDisplay.noteExternalOutput();
          showProgress();

          return {
            handled: true,
            result,
          };
        },
        builtInSystemPrompt,
        workspaceSystemPrompt: options.workspaceSystemPrompt ?? options.projectSystemPrompt,
        projectSystemPrompt: options.projectSystemPrompt,
        skillInventory: options.skillInventory,
        agentConfig: options.agentConfig,
      });

      verboseDisplay.closeReasoning();
      flushHeldAssistantText();

      // Persist before asserting: a turn rejected for unresolved tool calls still
      // produced real conversation, and throwing first discarded the user's own
      // message. Sanitizing keeps the saved history provider-valid.
      const persistableMessages = selectPersistableMessages(turnResult.messages);
      await persistCompletedChat({
        chat,
        messages: persistableMessages,
      });
      chat.messages = persistableMessages;

      assertCompletedChatTurn(turnResult);

      if (streamTraceEnabled) {
        await persistStreamTraceEvents({
          chat,
          streamTraceEvents,
        });
      }

      if (turnResult.status === 'cancelled') {
        pendingDisplay.clear();
        const cancellation = turnResult.cancellation;
        if (cancellation?.kind === 'tool_approval' && cancellation.message) {
          stderr.write(escapeControls(cancellation.message) + '\n');
        }
      } else if (options.streamOff) {
        pendingDisplay.clear();
        verboseDisplay.beforeAssistantText(lastStreamType);
        options.io.stdout.write(`${turnResult.assistantText}\n`);
      } else if (pendingDisplay.hasWrittenText()) {
        pendingDisplay.clear();
        options.io.stdout.write('\n');
      } else {
        pendingDisplay.clear();
      }

      return turnResult;
    } catch (error) {
      verboseDisplay.closeReasoning();
      pendingDisplay.clear();
      if (streamTraceEnabled) {
        const errorText = error instanceof Error ? error.message : String(error);

        streamTraceEvents.push({
          type: 'error',
          text: errorText,
          createdAt: new Date().toISOString(),
        });

        await persistStreamTraceEvents({
          chat,
          streamTraceEvents,
        });
      }

      throw error;
    }
  };
}
