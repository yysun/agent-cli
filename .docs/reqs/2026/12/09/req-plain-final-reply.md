# Turn ends like Codex and Claude Code; the plan is a checklist

agent-cli owns one task per turn; llm-router owns sub-agent orchestration and drives agent-cli one
turn at a time next to Claude Code and Codex agents. Both need the turn contract those agents share:
the turn ends when the model replies without calling a tool, and that reply is the output exactly as
written.

Today agent-cli ends turns differently:

- `llm-runtime`'s `complete()` rejects a plain reply unless the workspace changed, and asks again
  until the model calls `final_answer`. agent-cli prints that tool's `answer`, a rewritten copy.
  Measured 2026-12-09 at agent-cli 9f47813 in llm-router turns: `<world>pass</world>` reached stdout
  0/5 times; gemma4:e4b senders lost their `@receiver` line 3/3; 2/3 gemma sender turns failed with
  `max_iterations`; the history held the reply twice.
- After accepting plain replies, models still ended through `final_answer` while it was offered:
  gemma receiver 7/8 with the current prompts, 3/10 with reworded prompts, 0/10 once the tool was
  not offered (scratch builds).
- The plan (`update_plan`, b50c450..9f47813) also decides when a turn ends: steps advance only on
  host-matched tool receipts, a plain reply with open steps is rejected once, and a second one is
  replaced by "The plan still has unfinished work."
- A one-shot run without a terminal offered `ask_user_input`; it cancelled and exited 0 with empty
  stdout (1/9 sender turns).

Reference behaviour (read from shipped prompts and code, 2026-12-09): Codex 0.174, Copilot agent mode
(VS Code bundle) and microsoft/FreeHand end a turn on a reply without tool calls; Codex, Copilot and
Claude Code show a checklist the model updates itself (`update_plan`, `manage_todo_list`,
`TodoWrite`), never checked against tool receipts and never deciding the turn end. FreeHand's prompt
tells the model that a reply without a tool call ends the task. None offers a final-answer or
blocked tool.

## Acceptance criteria

- [x] A model response with text and no tool calls ends the turn. With `--stream-off`, stdout is that
      text exactly (only surrounding whitespace trimmed), including `@name` lines and tags such as
      `<world>pass</world>`; with streaming on, the terminal shows the same reply (printed when
      accepted). A turn without tool calls takes one model call. The saved chat holds the reply once.
- [x] agent-cli turns offer no control tools (`final_answer`, `blocked`). The built-in prompt and the
      runtime's injected loop contract tell the model to keep going until the task is done and that
      a reply without a tool call ends the turn. A control call a model emits anyway still ends the
      turn (`final_answer` with its answer; `blocked` as a failure).
- [x] The plan is a checklist the model maintains: `update_plan` takes the whole list of steps with
      statuses `pending`, `in_progress` or `completed` (at most one `in_progress`) and an optional
      explanation, like Codex. It never changes when the turn ends or what is printed, adds no model
      calls, and is not matched against tool results. The CLI (stderr) and Electron show it as
      today; when a turn ends with open steps, the checklist shows them Unfinished. Plans stay
      turn-scoped and out of saved messages. (User decision 2026-12-09: keep the checklist, drop the
      gates.)
- [x] Failures stay distinct from replies: provider errors, empty or truncated replies after the
      runtime's retries, and a `blocked` call exit non-zero with the message on stderr and nothing on
      stdout; truncated text is never printed as the reply.
- [x] A one-shot run with no interactive input does not offer `ask_user_input` and still offers every
      other built-in tool; a clarifying question arrives as the reply text. Interactive CLI
      sessions, a TTY one-shot run and Electron keep `ask_user_input`.
- [x] `llm-runtime`: `complete()` / `streamComplete()` with `defaultTextResponseMode: 'final_text'`
      accept a non-truncated plain reply as the final response (`status: 'completed'`, `output` =
      the text, saved once), offer no control tools, and inject a loop contract that matches the
      tools offered on every model call. Callers that omit the option or pass `'permissive'` /
      `'require_tool_result'` keep today's tools, contract and behaviour (rlpCRM passes
      `'permissive'`). An explicit mutation `completionGate` still applies. Unit tests cover these.
- [x] Docs describe the turn ending and the checklist: agent-cli `README.md`,
      `.wiki/flows/chat-turn-lifecycle.md`; llm-runtime `README.md`, `CHANGELOG.md` and the wiki
      pages on completion and the loop contract.
- [x] Live, with ollama/gemma4:e4b and azure/gpt-6-luna:
  - in the llm-router receiver and sender turns, every turn exits 0, stdout equals the saved reply,
    and no turn ends through a control tool (ending kind recorded; marker presence recorded as model
    compliance);
  - a multi-step workspace task (change a file and run a check) completes with one final reply,
    with a checklist shown when the model plans; (user decision 2026-12-09: gemma4:e4b, which mostly
    passes a quoted no-op instead of running the check (1 real of 5 on the shipped prompt), is
    accepted as a model limit; gpt-6-luna must pass)
  - an llm-router `direct-handoff` world with agent-cli as sender and receiver runs a message and a
    follow-up to `== done ==`.

## Constraints

- agent-cli stays agnostic of host protocols: no knowledge of `@mentions`, stop tokens or worlds.
- No new CLI flag or setting.
- llm-runtime changes are additive; existing modes are unchanged for other callers.
- Electron keeps working; its turns use the same core path and its checklist display.
- Without interactive input, a clarifying question is returned as the reply text with exit 0 and the
  chat saved for a follow-up; no structured "needs input" result (user decision, 2026-12-09).
- A model that cannot proceed explains in its reply (exit 0); there is no blocked signal (user
  decision, 2026-12-09).

## Non-goals

- A completion judge, nudges or forced continuation (Copilot autopilot style). Measure first.
- Exit codes for cancelled one-shot turns (approval unavailable in `ask` mode, a dismissed question)
  stay as today (exit 0, empty stdout); llm-router runs agents without approval prompts and already
  treats empty output as a failed turn.
- Publishing llm-runtime: agent-cli uses the local checkout; version bump and publication stay with
  the user, who must also bump agent-cli's `llm-runtime` dependency when it is published.
- Changing control tools in other llm-runtime modes.

## Supersedes

- `req-live-turn-progress.md`, `plan-live-turn-progress.md`, `test-live-turn-progress.md`: the rules
  that steps advance only on matched evidence, that a plain reply with open steps is retried, and
  that a second one is hidden behind the unfinished notice (one-line superseded notes).
- Living docs: agent-cli `README.md` (plan and turn-ending paragraphs),
  `.wiki/flows/chat-turn-lifecycle.md`; llm-runtime `README.md` Completion, `.wiki` completion and
  loop-contract pages.

## Blocking questions

None.
