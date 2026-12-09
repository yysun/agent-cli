# E2E: plain final reply (live)

Uses local Ollama (free) and Azure OpenAI (API-billed, user-approved for this testing). Budget: about
10 Azure turns. AGENTS.md's default live model (google/gemini-2.5-flash) is unavailable: its key
returns 402.

## Preconditions

- Built `bin/agent-cli.js` on PATH as `agent-cli`; llm-runtime rebuilt.
- Ollama serving `gemma4:e4b`; Azure variables `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_RESOURCE_NAME`,
  `AZURE_OPENAI_API_VERSION` and deployment `gpt-6-luna` available.
- llm-router checkout at `../llm-router` (for scenario 2).
- Workspace prompts and turn texts from llm-router's `direct-handoff` world: the receiver prompt
  ends replies with `<world>pass</world>`; the sender prompt hands off with `@receiver` at the start
  of a line.

## Scenario 1: direct turns

- Action: for each model (gemma4:e4b ×3, gpt-6-luna ×2) and each role (receiver, sender), run
  `agent-cli --workspace <ws> --verbose --stream-off --tool-permission read --web-search false
  --provider <p> --model <m> --new-chat -- <turn text>` with stdin not a TTY.
- Expected:
  - exit 0; stdout equals the saved chat's last assistant message (trimmed);
  - no rejected retry: the chat holds exactly one assistant text message (with `--stream-off`,
    rejected drafts would be saved as extra text messages);
  - ending kind from the verbose `model.response` line: `finish_reason=stop` is a plain reply,
    `tool_calls` is `final_answer`; at most 1 in 10 per model end through `final_answer`;
  - marker presence (stop tag for receiver, `@receiver` line for sender) is recorded per model;
    it measures model compliance, not agent-cli.

## Scenario 2: question without a terminal

- Action: run the sender turn with an under-specified request ("Plan a trip.") and stdin not a TTY.
- Expected: exit 0, non-empty stdout; no `ask_user_input` call in the verbose log; if the model
  asks a question it is in stdout.

## Scenario 3: llm-router world

- Action: `llm-router init direct-handoff`, set sender and receiver to agent-cli
  (`ollama/gemma4:e4b`; then sender `azure/gpt-6-luna`), run "Plan a 3-day trip to Kyoto in two
  sentences." then "Make it a budget trip." (3 runs with gemma, 1 with Azure).
- Expected: each message exits 0, the receiver runs, `== done ==` prints, and the follow-up resumes
  both agents' chats.
