# Agent CLI

Local-first agent runtime, flat `.agent-world` chat storage, one CLI binary, and a minimal Electron shell.

The supported boundary is intentionally small: run agents locally through `agent-cli`, keep chat state on disk, load workspace instructions from `AGENTS.md`, and build the desktop shell from `electron/`.

## What Stays

- `cli/src/agent-cli.ts`: CLI argument parsing, one-shot turns, and interactive terminal chat.
- `cli/src/turn-executor.ts`: terminal turn execution and stream-trace persistence.
- `core/agent-runtime.ts`: provider/runtime integration.
- `core/chat-store.ts`: flat chat storage under `.agent-world/chats`.
- `core/agent-files.ts`: built-in prompt, workspace `AGENTS.md`, and skill inventory loading.
- `electron/`: Electron main/preload code and the Electron-owned renderer.
- `bin/agent-cli.js`: generated CLI executable.

## What Is Gone

- No relay server.
- No web app.
- No `agent-world-cli` binary.
- No `agent-cli --remote`.
- No worlds, world ids, registry, agents folder, or `agent.json`.

## Install

```sh
npm install
```

## Build

```sh
npm run build
```

Build the Electron shell separately:

```sh
npm run electron:build
```

## Run

```sh
npm run agent-cli -- "Summarize this workspace"
```

Start a new chat:

```sh
npm run agent-cli -- --new-chat "Map my next move"
```

`--new-chat` writes `chat_id=<id>` to stderr as soon as the chat is saved. The
assistant reply goes to stdout. In Bash or zsh, use `sed` to capture just the ID.

```bash
CHAT_ID=$(set -o pipefail; agent-cli --new-chat "First message" 2>&1 >/dev/null | sed -n 's/^chat_id=//p')
```

You can also use `/chats` in interactive mode to find a saved chat ID. Pass the
saved ID to `--chat-id` to send a follow-up.

```sh
agent-cli --chat-id "$CHAT_ID" "Follow-up message"
```

From this checkout, use `npm run agent-cli -- --chat-id "$CHAT_ID" "Follow-up message"`.
Use `--workspace <path>` if the chat belongs to a different workspace. The chat
becomes current when the turn is saved.

Use interactive mode by omitting the message:

```sh
npm run agent-cli --
```

Interactive commands:

- `/new` or `/clear`: start a fresh chat
- `/chats`: list persisted chats
- `/use <chatId>`: switch chats
- `/exit` or `/quit`: leave interactive mode

Start Electron:

```sh
npm run electron:start
```

For multi-step workspace work, the agent can show a live checklist (`update_plan`,
like Codex): the model sends the whole list of steps with their statuses and a
short explanation when the plan changes. Electron shows it in Chat, and the
terminal writes it to stderr. The checklist belongs to the current turn, is
cleared on a new turn or chat switch, and never decides when the turn ends. Tool
approval applies to the work itself.

A turn ends when the model replies without calling a tool, as in Claude Code,
Codex and Copilot. That reply is the output exactly as written, saved once; no
`final_answer` or `blocked` tool is offered. If the work cannot continue, the
reply says what was done and what remains, and steps still open show as
Unfinished. The reply can end with one concrete next step when there is a useful
follow-up. Provider errors, empty or truncated replies, and a stray `blocked`
call fail the turn: nothing on stdout, the message on stderr, exit code 1.

## Runtime Settings

Tool permission modes:

- `auto`: tools run without asking.
- `ask`: executable tool calls are presented for approval before any tool in the batch runs. The CLI prompts on the terminal; the Electron app renders an in-chat approval card. Denial, dismissal, timeout, malformed approval, or approval callback failure cancels the turn without executing the batch or returning to the model for a retry. When no interactive prompt is available, the turn is cancelled rather than silently approved.
- `read`: the runtime restricts execution to read-only tools.

A turn ends the way it does in Claude Code and Codex: when the model replies in
plain text without calling a tool. That reply is the turn's output exactly as
written, including lines such as `@name` handoffs or tags a host relies on, and it
is saved once in the chat. With streaming on, the reply is printed when it is
accepted rather than token by token. Hosts that run `agent-cli` one turn at a time
(for example llm-router) can read stdout as the agent's reply.

`ask_user_input` is separate from executable approval. It collects clarification or
preferences, supports custom single-select answers only when a question sets
`allowOther: true`, and is validated before the model resumes. Skipping, dismissing,
timing out, or submitting an invalid answer cancels the turn; it never authorizes a
later tool call. A one-shot run without a terminal does not offer `ask_user_input`;
the model asks in its reply instead, and the next message can answer it.

`AGENT_CLI_PAST_MESSAGES` controls how many prior messages are sent to the model. When it is unset, the full persisted conversation is sent; set it to `0` to send none, or to `N` to send the last `N`.

LLM-time defaults come from the selected workspace `.env`:

```sh
AGENT_CLI_PROVIDER=openai
AGENT_CLI_MODEL=gpt-5
AGENT_CLI_TEMPERATURE=0.2
AGENT_CLI_MAX_TOKENS=4096
AGENT_CLI_TOOL_PERMISSION=ask
AGENT_CLI_REASONING_EFFORT=medium
AGENT_CLI_PAST_MESSAGES=20
AGENT_CLI_STREAM=true
AGENT_CLI_STREAM_TRACE=false
AGENT_CLI_WEB_SEARCH=false
AGENT_CLI_GLOBAL_SKILLS=false
```

CLI flags override `.env`:

- `--provider <name>`
- `--model <name>`
- `--temperature <number>`
- `--max-tokens <number>`
- `--tool-permission <auto|ask|read>` (`ask` prompts on the terminal before each tool call)
- `--reasoning-effort <level>`
- `--past-messages <count>`
- `--stream-trace <true|false>`
- `--web-search <true|false|low|medium|high>`
- `--workspace <path>`

Example:

```sh
npm run agent-cli -- --provider openai --model gpt-5 "Inspect this repo"
```

## Prompt Loading

Agent CLI always uses its built-in system prompt. If the workspace has `AGENTS.md`, Agent CLI reads it from the selected workspace root and layers it into the system prompt for the model. `AGENTS.md` is instruction context, not persisted chat history.

## Workspace And Storage

Workspace root resolution:

1. `--workspace <path>`
2. current working directory

Durable workspace state is flat:

```text
.agent-world/
  world.json
  chats/
    current.json
    {chatId}/
      chat.json
      messages.jsonl
      summary.md
      events.jsonl
  skills/
    .../SKILL.md
```

Workspace skills in `.agent-world/skills` always load. Global skills are opt-in: set `AGENT_CLI_GLOBAL_SKILLS=true` to also load `~/.agent-world/skills` and `~/.agents/skills`. Workspace skills win when skill ids collide.

If `.agent-world/world.json` exists, CLI startup diagnostics parse it as best-effort metadata, then print the configured workflow plus agent list when present. This file is metadata for display; it does not restore persisted worlds or agent selection.

No `.chats` compatibility path is current. No `.agent-world/worlds`, registry, `agents`, or `agent.json` layout is current.

## Environment

`.env` is loaded from the selected workspace root and is limited to credentials and `AGENT_CLI_*` runtime defaults. CLI flags override `.env`; `.env` does not select the workspace.

Supported credential keys include:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GOOGLE_API_KEY`
- `XAI_API_KEY`
- `OPENAI_COMPATIBLE_API_KEY`
- `OPENAI_COMPATIBLE_BASE_URL`
- `OLLAMA_BASE_URL`
- `AZURE_OPENAI_API_KEY`
- `AZURE_OPENAI_RESOURCE_NAME`
- `AZURE_OPENAI_DEPLOYMENT_NAME`
- `AZURE_OPENAI_API_VERSION`

## Validation

```sh
npm run check
npm run test:unit
npm run test:e2e
npm run electron:build
```

`npm test` runs syntax, unit, and local `agent-cli` E2E checks.

Real-LLM E2E runs (`npm run test:e2e`) use provider `google` with model `gemini-2.5-flash` and require `GOOGLE_API_KEY`.
