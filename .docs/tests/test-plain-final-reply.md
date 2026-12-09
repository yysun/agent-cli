# E2E: turn ends on the plain reply (live)

Uses local Ollama (free) and Azure OpenAI (API-billed, user-approved for this testing). Budget: about
12 Azure turns. AGENTS.md's default live model (google/gemini-2.5-flash) is unavailable: its key
returns 402.

## Preconditions

- Built `bin/agent-cli.js`; llm-runtime rebuilt (agent-cli links the local checkout).
- Ollama serving `gemma4:e4b`; Azure variables `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_RESOURCE_NAME`,
  `AZURE_OPENAI_API_VERSION` and deployment `gpt-6-luna` available.
- llm-router checkout at `../llm-router` (scenario 4).
- Turn texts and prompts from llm-router's `direct-handoff` world: the receiver prompt ends replies
  with `<world>pass</world>`; the sender prompt hands off with `@receiver` at the start of a line.
- All runs use stdin that is not a TTY.

## Scenario 1: direct turns

- Action: for each model (gemma4:e4b ×3, gpt-6-luna ×2) and each role (receiver, sender), run
  `agent-cli --workspace <ws> --verbose --stream-off --tool-permission read --web-search false
  --provider <p> --model <m> --new-chat -- <turn text>`.
- Expected:
  - exit 0; stdout equals the saved chat's last assistant message (trimmed);
  - the chat holds exactly one assistant text message;
  - ending kind from the last verbose `model.response` line is `finish_reason=stop`; no turn ends
    through `final_answer` or `blocked`;
  - marker presence (stop tag for receiver, `@receiver` line for sender) is recorded per model as
    model compliance.

## Scenario 2: question without a terminal

- Action: run the sender turn with an under-specified request ("Plan a trip.").
- Expected: exit 0, non-empty stdout; no `ask_user_input` call in the verbose log; a question, if
  asked, is in stdout.

## Scenario 3: multi-step workspace task

- Action: in a workspace holding `package.json` with `{"version":"1.0.0"}`, run with
  `--tool-permission auto --stream-off --verbose`: "Update package.json to version 2.0.0, then run
  `node -e \"process.exit(require('./package.json').version==='2.0.0'?0:1)\"` to verify it." (gemma
  ×3, gpt-6-luna ×1).
- Expected: exit 0; `package.json` holds 2.0.0; the verification command ran; one final reply that
  says what changed; if the model planned, the checklist appears on stderr and does not appear on
  stdout. Record completions per model (risk threshold: gemma failing 2 of 3).

## Scenario 4: llm-router world

- Action: `llm-router init direct-handoff`, set sender and receiver to agent-cli
  (`ollama/gemma4:e4b`; then sender `azure/gpt-6-luna`), run "Plan a 3-day trip to Kyoto in two
  sentences." then "Make it a budget trip." (2 worlds with gemma, 1 mixed).
- Expected: each message exits 0, the receiver runs, `== done ==` prints, and the follow-up resumes
  both agents' chats.
