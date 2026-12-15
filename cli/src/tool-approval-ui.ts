/**
 * Agent CLI Tool Approval UI
 *
 * Purpose:
 * - Turn runtime tool-approval requests into terminal prompts when tool permission is `ask`.
 *
 * Key features:
 * - Shows escaped command arguments and file changes. Oversized approvals fail closed.
 * - Denies by default: an unanswerable prompt returns a denial reason instead of blocking the turn.
 * - Leaves host-owned human-input tools ungated so they produce one prompt, not two.
 *
 * Recent changes:
 * - 2026-07-28: Returned explicit 0.7 approve/cancel decisions with fail-closed reasons.
 * - 2026-07-27: Added the CLI approval gate so `--tool-permission ask` actually prompts.
 */
import path from 'node:path';
import type { LLMRuntimeToolApprovalResponse } from 'llm-runtime';
import { isHumanInputToolName } from './human-input-ui.js';
import { summarizeToolCall } from './tool-trace-renderer.js';

export interface ToolApprovalPrompt {
  question(query: string): Promise<string>;
}

export interface ToolApprovalOutput {
  write(chunk: string): void;
}

export interface ToolApprovalRequest {
  toolCallId?: unknown;
  toolName?: unknown;
  arguments?: unknown;
  workspace?: string;
  filePreview?: { file: string; operation: string; startLine: number; removed: string[]; added: string[] };
}

export interface CreateCliApprovalGateOptions {
  prompt?: ToolApprovalPrompt;
  output: ToolApprovalOutput;
  beforePrompt?: () => void;
  afterPrompt?: () => void;
}

const APPROVE_TOKENS = new Set(['y', 'yes', 'a', 'approve']);
const DENY_TOKENS = new Set(['n', 'no', 'd', 'deny', '']);

export function readToolApprovalName(request: ToolApprovalRequest): string {
  const toolName = String(request?.toolName ?? '').trim();
  return toolName || 'unknown_tool';
}

function escapeControls(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (ch) => JSON.stringify(ch).slice(1, -1) === ch
    ? '\\u{' + ch.codePointAt(0)!.toString(16) + '}' : JSON.stringify(ch).slice(1, -1));
}

function quoted(value: unknown) {
  return escapeControls(JSON.stringify(value));
}

export function formatToolApprovalCheckpoint(request: ToolApprovalRequest): string {
  const tool = readToolApprovalName(request);
  const lines = ['', 'Approve tool call: ' + escapeControls(tool)];
  if (tool === 'shell_cmd') {
    const args = request.arguments as Record<string, unknown>;
    const params = args.parameters ?? [];
    if (typeof args.command !== 'string' || !Array.isArray(params) || params.some(p => typeof p !== 'string')) {
      throw new Error('Cannot preview command arguments');
    }
    const directory = typeof args.directory === 'string' && args.directory.trim() ? args.directory : '.';
    lines.push('  directory: ' + quoted(path.resolve(request.workspace ?? process.cwd(), directory)),
      '  argv: ' + quoted([args.command.trim(), ...params]));
  } else if (tool === 'edit_file' || tool === 'write_file') {
    const file = request.filePreview;
    if (!file) throw new Error('Missing file preview');
    lines.push('  ' + file.operation + ' ' + quoted(file.file) + ' at line ' + file.startLine);
    for (const [sign, rows] of [['-', file.removed], ['+', file.added]] as const) {
      if (rows.length > 200) throw new Error('Too many lines to approve. Request a smaller change.');
      for (const row of rows) lines.push(sign + ' ' + quoted(row));
    }
    if (!file.removed.length && !file.added.length) lines.push('  No text changes');
  } else {
    lines.push('  ' + escapeControls(summarizeToolCall(tool, request.arguments).summary));
  }
  const preview = lines.join('\n') + '\n';
  if (preview.length > 16000) throw new Error('Too large to approve. Request a smaller change.');
  return preview;
}

export function createToolApprovalPromptText(request: ToolApprovalRequest): string {
  return `Approve ${escapeControls(readToolApprovalName(request))}? [y/N]: `;
}

/**
 * Builds the approval gate the CLI hands to `runChatTurn`. Core only consults it
 * when the resolved tool permission is `ask`, so this never runs for `auto`/`read`.
 */
export function createCliApprovalGate(options: CreateCliApprovalGateOptions) {
  return {
    async requestApproval(request: ToolApprovalRequest): Promise<LLMRuntimeToolApprovalResponse> {
      const toolName = readToolApprovalName(request);

      // These are handled by the host `handleToolCall` hook, which runs its own
      // prompt. Gating them here would ask the user twice for one interaction.
      if (isHumanInputToolName(toolName)) {
        return { decision: 'approve' };
      }

      if (!options.prompt) {
        return {
          decision: 'cancel',
          reason: 'dismissed',
          message: `Tool execution denied: interactive approval is unavailable for ${toolName}.`,
        };
      }

      options.beforePrompt?.();

      try {
        options.output.write(formatToolApprovalCheckpoint(request));

        while (true) {
          const rawAnswer = await options.prompt.question(createToolApprovalPromptText(request));
          const answer = rawAnswer.trim().toLowerCase();

          if (APPROVE_TOKENS.has(answer)) {
            return { decision: 'approve' };
          }

          if (DENY_TOKENS.has(answer)) {
            return {
              decision: 'cancel',
              reason: 'rejected',
              message: `Tool execution denied by user: ${toolName}.`,
            };
          }

          options.output.write('Answer y to approve or n to deny.\n');
        }
      } finally {
        options.afterPrompt?.();
      }
    },
  };
}
