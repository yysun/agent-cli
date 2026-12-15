---
title: "Chat Turn Lifecycle"
type: "flow"
status: "active"
language: "default"
source_paths:
  - "README.md"
  - "cli/src/agent-cli.ts"
  - "cli/src/turn-executor.ts"
  - "cli/src/pending-display.ts"
  - "cli/src/completed-activity.ts"
  - "core/agent-runtime.ts"
  - "core/context-budget.ts"
  - "core/chat-store.ts"
  - "core/workspace-environment.ts"
updated_at: "2026-12-15"
---

# Chat Turn Lifecycle

This is the path for a normal local run such as `agent-cli "Summarize this repo"`.

1. `cli/src/agent-cli.ts` parses flags and the user message.
2. `prepareWorkspaceEnvironment()` resolves the workspace and loads allowlisted `.env` keys from the selected workspace.
3. `ensureWorkspaceStorage()` creates `.agent-cli`, `.agent-cli/chats`, and `.agent-cli/skills` under the resolved workspace.
4. Runtime defaults from `.env` and CLI overrides are normalized by `resolveEffectiveAgentConfig()`.
5. The CLI loads `AGENTS.md`, skill inventory, and the requested chat.
6. `createTurnExecutor()` calls `runChatTurn()` in [[model-runner-handoff]].
7. `core/agent-runtime.ts` applies the prior-message cap, builds system messages and runs the completion loop. Each call uses `prepareMessages` to apply the [context budget](../../README.md#context-budget) in `core/context-budget.ts`. The CLI shortens or removes earlier context only in the outgoing view. A budget failure after tool work preserves completed calls and results through the normal save path.
8. Tool calls are handled by `llm-runtime`; terminal `ask_user_input` calls are intercepted by the CLI. A one-shot run without a terminal does not offer `ask_user_input` (every other built-in stays), so a clarifying question comes back as the reply.
   The turn ends when the model replies in plain text without tool calls (`defaultTextResponseMode: 'final_text'`), as in Claude Code and Codex. That reply is the output, verbatim. No control tools (`final_answer`, `blocked`) are offered; a stray control call still ends the turn (`final_answer` with its answer, `blocked` as a failure). The `update_plan` checklist is display only: open steps show as Unfinished when the turn ends, and the reply is printed unchanged. Truncated or empty replies fail the turn rather than being printed.
9. Completed messages are saved by [[chat-store]] under `.agent-cli/chats/{chatId}`.
10. Optional stream-trace events are saved to the chat's `events.jsonl`.

The CLI registers `search_content` and `edit_file` as extra tools in both modes.
Both execution and approval use the shared `llm-runtime/coding-tools` entry point.
The [source build](../../README.md#build-from-source) installs the pinned runtime release from npm.
In ask mode a file preview belongs to a single approved call. Core checks file state again
before execution. Verbose shell rows take their status from the runtime envelope.

## Interactive Mode

If the CLI has no positional message, setup still happens and then the process enters [[auto-interactive-mode]]. `/new`, `/clear`, `/chats`, and `/use <chatId>` call the same chat-store functions as one-shot turns.

## Streaming Behavior

- By default the reply goes to stdout once it is accepted, not token by token (a stray `final_answer` answer streams as it is accepted).
- Streamed turns on TTY stdout show a temporary [[cli-input-ui|status line]] during model waits and tool activity. Its clock spans the turn. The ordered `model_start` event publishes the preceding tool results as a grouped summary above the spinner. A plan-only round preserves the last group. Neither display row delays the next request. Both yield to prompts and clear at settlement.
- `--stream-off` suppresses the indicator and prints the final assistant response. Redirected stdout also skips the indicator.
- Verbose diagnostics and tool traces go to stderr.
- Empty skill scopes are omitted from verbose startup diagnostics, so the CLI no longer prints `project: none`.

## What Does Not Persist

The built-in prompt, `AGENTS.md`, and generated skill inventory message are request-time inputs only. They are not written into the chat transcript. [[prompt-and-skill-loading]] explains that boundary.
