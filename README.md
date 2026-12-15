# Agent CLI

Run agents locally through `agent-cli` in one-shot or interactive mode. The CLI reads workspace instructions from `AGENTS.md` and saves chats under `.agent-cli/chats`.

## What Stays

- `cli/src/agent-cli.ts`: CLI argument parsing, one-shot turns, and interactive terminal chat.
- `cli/src/turn-executor.ts`: terminal turn execution and stream-trace persistence.
- `core/agent-runtime.ts`: provider/runtime integration.
- `core/chat-store.ts`: flat chat storage under `.agent-cli/chats`.
- `core/agent-files.ts`: built-in prompt, workspace `AGENTS.md`, and skill inventory loading.
- `bin/agent-cli.js`: generated CLI executable.

## What Is Gone

- No relay server.
- No web app.
- No `agent-cli --remote`.
- No workflow metadata, agent registry, or persisted agents.

## Install

Use Node.js 22 or later. The npm package installs the `agent-cli` command.

```sh
npm install -g @apprun/agent-cli
agent-cli --help
```

## Build from source

From the `agent-cli` checkout, install the locked dependencies and build the CLI.
`npm ci` installs the published `llm-runtime` package from npm.

```sh
npm ci
npm run build
```

## Run

```sh
agent-cli "Summarize this workspace"
```

Start a new chat:

```sh
agent-cli --new-chat "Map my next move"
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
agent-cli
```

Interactive commands:

- `/new` or `/clear`: start a fresh chat
- `/chats`: list persisted chats
- `/use <chatId>`: switch chats
- `/exit` or `/quit`: leave interactive mode

During a streamed turn, the CLI shows the latest batch of completed work
above the live status line while it waits for the model.

```text
✓ 3 file reads · ✓ 1 edit · ✗ 1 command failed
⠹ Waiting for model · 12s · Step 2/3 · 5 tools
```

Green checks and red crosses count operations. Two reads of one file count
as two reads. The summary stays through plan updates and gives way immediately
when new tools start or the answer arrives. A direct `node --test` run gets
“Tests passed” when it exits successfully with a visible, untruncated report
showing passing tests and zero failures. Other successful commands get a
generic success label. Use `--verbose` for individual results.

The spinner runs locally during model waits and tool calls. The clock covers
the whole turn, including time spent answering prompts. Step numbers come
from the current plan. The cumulative tool count includes failed results
and excludes plan updates and input prompts. Both rows yield to prompts.
Piping stdout or using `--stream-off` disables the display.

For multi-step work, the CLI writes a live checklist to stderr. Each `update_plan`
call supplies the current steps, their statuses, and an optional explanation.
The checklist lasts for one turn. It has no effect on tool approval or when the
turn ends.

A turn ends when the model replies without calling a tool, as in Claude Code,
Codex and Copilot. That reply is the output exactly as written, saved once; no
`final_answer` or `blocked` tool is offered. If the work cannot continue, the
reply says what was done and what remains, and steps still open show as
Unfinished. The reply can end with one concrete next step when there is a useful
follow-up. Provider errors, empty or truncated replies, and a stray `blocked`
call fail the turn: nothing on stdout, the message on stderr, exit code 1.

## Coding tasks

Run from a project directory to inspect and approve changes.

```sh
agent-cli --tool-permission ask --verbose "Fix the failing addition test and run it again."
```

The CLI offers two coding tools in both interactive and one-shot sessions.

- `search_content` uses the ripgrep binary npm installs with `llm-runtime` on macOS,
  Windows and Linux. Keep npm optional dependencies enabled. No separate ripgrep install
  is needed. Literal search is the default. Regex, file globs
  (directory filters require Node 22.5+) and up to five lines of context are available.
  It honors workspace ignore files, skips hidden files, links and common output and dependency
  folders, and returns up to 100 rows of 500 characters. Narrow large queries. `search_files`
  continues to find files by name.
- `edit_file` changes one unique exact match in a workspace text file. A missing or ambiguous
  match requires a fresh read or more context. It replaces the file atomically after checking
  its contents and permissions again. Keep external writers idle during the final check and rename.
  Replacement preserves ordinary permissions but creates a new inode. Both coding tools limit
  source files to 1 MiB. `write_file` still supports deliberate full rewrites and new files.

In `ask` mode review the program, argument array and working directory before approving a command.
Commands run with your account's privileges. Arguments may contain sensitive values.
File prompts show the path, starting line and removed and added lines as quoted text.
Unsafe paths, binary files, linked files, existing files over 1 MiB and previews exceeding
200 lines per side or 16,000 characters cannot be approved. Split large changes into smaller edits.
A file changed after preview requires fresh approval. A denied batch never starts.
If an earlier approved operation changes a later target, the later write fails and earlier work stays.

With `--verbose`, check the command exit status and any timeout, abort or truncation notice.
A successful CLI turn only means the model replied. Check the individual test outcomes.

## Runtime Settings

Tool permission modes:

- `auto`: tools run without asking.
- `ask`: the CLI prompts in the terminal for approval before any tool in the batch runs. Denial, dismissal, timeout, malformed approval, or approval callback failure cancels the turn without executing the batch or returning to the model for a retry. When no interactive prompt is available, the turn is cancelled rather than silently approved.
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

### Context budget

Each model call, including calls after tools run, has a default budget of **32,000 estimated message tokens**. Set `--context-budget 8000` for a smaller window or set `AGENT_CLI_CONTEXT_BUDGET` in the workspace. The flag takes precedence. Use a positive integer. The CLI estimates one token per three UTF-8 bytes of the JSON message array, rounded up. Actual tokenization varies. Leave room for tool definitions, runtime tool guidance, provider formatting and the response. `--max-tokens` controls output separately.

`--past-messages` or `AGENT_CLI_PAST_MESSAGES` first limits eligible history. Unset considers the full chat, `0` excludes history and `N` considers the last N messages. A leading tool result whose call falls outside that range is skipped.

When messages exceed the budget, the CLI shortens tool output to marked excerpts and drops older turns or whole tool exchanges as needed. It keeps system instructions, your latest request, current clarification answers and the latest active tool batch. Only the model view changes. No extra model call or summary is saved. Resume the chat with a larger budget to include more of the original transcript.

If required messages alone exceed the limit, the CLI stops before the next model request. Tools may already have changed files. Completed calls and results are saved before reporting the budget error. Check that work before continuing with a larger budget.

LLM-time defaults come from the selected workspace `.env`:

```sh
AGENT_CLI_PROVIDER=openai
AGENT_CLI_MODEL=gpt-5
AGENT_CLI_TEMPERATURE=0.2
AGENT_CLI_MAX_TOKENS=4096
AGENT_CLI_CONTEXT_BUDGET=32000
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
- `--base-url <url>` (for `openai-compatible` and `ollama`)
- `--temperature <number>`
- `--max-tokens <number>`
- `--context-budget <tokens>`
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

### ChatGPT subscription

Install the [Codex CLI](https://developers.openai.com/codex/cli/) on PATH. Run `codex login` and choose **Sign in with ChatGPT**. If you already use Codex, check your login first.

```sh
codex login status
agent-cli --provider chatgpt "Inspect the failing tests"
```

To select it for a workspace, set `AGENT_CLI_PROVIDER=chatgpt` in its `.env`. The default model is `gpt-6.3-astra`. Use `--model` or `AGENT_CLI_MODEL` to select a model available to your account.

When switching from the example `.env`, remove the Ollama model or replace it, and unset `AGENT_CLI_TEMPERATURE` and `AGENT_CLI_MAX_TOKENS`. Codex does not expose those controls. Omit `--base-url`. No API key or local server is needed. If login fails, run `codex login` again with ChatGPT sign-in.

The runtime sends conversation history, tool definitions and results through [Codex non-interactive mode](https://developers.openai.com/codex/noninteractive/). Subscription limits apply. Agent CLI keeps its normal tool permissions and chat storage. Each model call starts a fresh Codex process, so replies arrive a turn at a time. Codex web search is disabled.

### Claude Code subscription

Use your own [Claude Code installation](https://code.claude.com/docs/en/quickstart) on PATH. Sign in through Claude Code, then run Agent CLI.

```sh
claude auth login --claudeai
claude auth status
agent-cli --provider claude-code "Inspect the failing tests"
```

Set `AGENT_CLI_PROVIDER=claude-code` in the workspace `.env` to reuse this selection. The default model is `sonnet`. Remove any old `AGENT_CLI_MODEL` or set it to a Claude model available on your plan. Flags override workspace settings.

The provider requires a first-party Claude subscription login. For a sign-in error, check `claude auth status` and sign in again. The separate `anthropic` provider uses an API key. Omit `--base-url`, `AGENT_CLI_TEMPERATURE` and `AGENT_CLI_MAX_TOKENS`. Supported reasoning efforts are default, low, medium and high.

The runtime sends each turn's messages, tool definitions and results through [Claude Code print mode](https://code.claude.com/docs/en/headless). Responses arrive one model turn at a time. Agent CLI retains chat storage and tool approvals. Claude Code's native tools and search are disabled. [Plan usage](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) and any extra usage settings on the account apply.

### Custom API endpoints

`--base-url` overrides `OPENAI_COMPATIBLE_BASE_URL` or `OLLAMA_BASE_URL` for one
invocation, including all turns in an interactive session. The provider and model
can come from flags or the environment.

```sh
agent-cli --provider ollama --model my-model --base-url http://localhost:11434/v1 "Hello"
agent-cli --provider openai-compatible --model my-model --base-url=https://gateway.example.com/v1 "Hello"
```

Use a trusted HTTP or HTTPS API root. The client appends `/chat/completions`.
Leave credentials, query strings and fragments out of the URL. With
`openai-compatible`, the CLI sends `OPENAI_COMPATIBLE_API_KEY` to the selected
endpoint. Set that key in the shell or workspace `.env`. Ollama needs no API key.

## Prompt Loading

Agent CLI always uses its built-in system prompt. If the workspace has `AGENTS.md`, Agent CLI reads it from the selected workspace root and layers it into the system prompt for the model. `AGENTS.md` is instruction context, not persisted chat history.

## Workspace And Storage

Workspace root resolution:

1. `--workspace <path>`
2. current working directory

Durable workspace state is flat:

```text
.agent-cli/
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

Workspace skills in `.agent-cli/skills` always load. Global skills are opt-in: set `AGENT_CLI_GLOBAL_SKILLS=true` to also load `~/.agent-cli/skills` and `~/.agents/skills`. Workspace skills win when skill ids collide.

### Copying existing chats and skills

Agent CLI starts fresh in `.agent-cli`. It leaves `.agent-world` untouched. To bring selected data forward, close the CLI and copy whole folders using the paths below. Skip any destination folder that already exists to avoid mixing transcripts or replacing skills.

| Data | Copy from | Copy to |
| --- | --- | --- |
| Workspace chat | `.agent-world/chats/<chatId>/` | `.agent-cli/chats/<chatId>/` |
| Workspace skill | `.agent-world/skills/<skill>/` | `.agent-cli/skills/<skill>/` |
| Personal skill | `~/.agent-world/skills/<skill>/` | `~/.agent-cli/skills/<skill>/` |

Keep the same folder names and leave `current.json` in place. Restart the CLI, run `/chats`, then use `/use <chatId>` to select a copied chat. Personal skills still require `AGENT_CLI_GLOBAL_SKILLS=true`.

Keep `.agent-cli/` in the workspace's `.gitignore` to protect chat history.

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
```

`npm test` runs the build, syntax checks, unit tests, and CLI end-to-end tests.
The live suite uses `google` with `gemini-2.5-flash` and requires `GOOGLE_API_KEY`.

Run the release checks without provider credentials. This builds the CLI and runs
the unit tests and all scripted end-to-end tests against local fixtures.

```sh
npm run test:offline
```

## Publish to npm

When upgrading the runtime, pin the published version with
`npm install --save-exact llm-runtime@<version>` and commit both `package.json`
and `package-lock.json`. Run `npm run test:offline` before tagging the CLI.

[Publish to npm](https://github.com/yysun/agent-cli/actions/workflows/publish.yml)
runs when you push a new stable tag (`X.Y.Z` or `vX.Y.Z`) matching the version in
`package.json`. Push only one tag per version. The workflow runs the release checks,
installs the tarball in a temporary directory, verifies `agent-cli --help`, and
publishes that tarball publicly with provenance.

For releases after `0.1.0`, npm [trusted publishing](https://docs.npmjs.com/trusted-publishers/)
authorizes `yysun/agent-cli` to publish through `publish.yml` using GitHub Actions OIDC.

From a clean, up-to-date `main` checkout, bump the version and push the tag npm creates.

```sh
tag=$(npm version patch) && git push origin main && git push origin "refs/tags/$tag"
```
