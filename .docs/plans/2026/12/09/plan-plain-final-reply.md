# Plan: turn ends on the plain reply; the plan is a checklist

Story bases: agent-cli `9f47813`, llm-runtime `f3dcd7b` (both clean at start).

Baseline before changes: llm-runtime `npm test` 293/293; agent-cli `test:unit` 201/201; agent-cli
`test:e2e` (only `tests/e2e/agent-cli.e2e.test.js`) has 4 live Google scenarios failing with HTTP
402 (prepaid credits depleted); they pass on ollama/gemma4:e4b from a scratch copy (4/4). The
scripted `live-turn-progress` file (CLI and Electron) is run directly. `test:e2e:electron` is a live
Gemini test and cannot run while the key is depleted.

## Done so far (committed)

- llm-runtime `8c780cb`: `defaultTextResponseMode: 'final_text'` accepts a non-truncated plain reply
  (facade maps it to the loop's `'permissive'` and classifies text as final after the length check
  and an explicit mutation gate). Docs `b1deb7a`, `3c9a3bf`.
- agent-cli `5eb1785`, `093dccf`: passes `'final_text'`; full built-in map without `ask_user_input`
  when no prompt can answer; scripted e2e `plain-final-reply.e2e.test.js` in `test:e2e`.
- AR rounds 1–3 passed; CR rounds 1–2 passed (non-low risk).

## Evidence that changed the design

First live run of the built CLI: gemma receiver turns ended through `final_answer` 7/8, losing the
stop token. Scratch variants (receiver, gemma): agent-cli prompt without `final_answer` 3/5; plus
runtime contract asking for plain text 3/10; plus `final_answer` not offered 0/10.

Comparison with shipped tools (Codex 0.174 binary strings, Copilot extension in the VS Code bundle,
microsoft/FreeHand source): all end the turn on a reply without tool calls and print it; none offers
a final-answer or blocked tool; Codex/Copilot/Claude Code plans are model-maintained checklists
(`update_plan` with `step`/`status` and `explanation` in Codex) that never gate the turn end. User
decisions: keep the checklist and drop the gates; offer no control tools.

## Decisions

- **llm-runtime, `'final_text'` offers no control tools.** The loop's `complete` wrapper gets an
  internal option to skip adding the control tool definitions; the facade sets it for `'final_text'`.
  The reserved-name collision assert still runs, so a host tool named `final_answer` or `blocked` is
  rejected rather than hijacked by name-based control parsing (AR4 N1). The protocol-violation
  instruction (`completion-loop.ts:284`) also follows the offered tools. Control
  calls a model emits anyway are still parsed by name (`completion-loop.ts:1218`): `final_answer`
  completes with its answer, `blocked` fails.
- **The loop contract follows the tools offered**, computed where it is injected: the loop wrapper
  (`mergeCompletionLoopSystemPrompt`, from the request's `extraTools`) and `injectToolGuidance`
  (`runtime.ts`, from the resolved tools), so every model call agrees (AR round 3). Without
  `final_answer`, the line "prefer finishing by calling `final_answer`" becomes "When the task is
  done, reply without calling a tool: that reply ends the turn, so say what was produced and where."
  (FreeHand's wording), the `final_answer` stop item is dropped, and "reporting a real permission,
  capability, or safety block" becomes "explaining in your reply a real permission, capability, or
  safety block" (AR4 N2). With control tools offered, the text is unchanged.
- **agent-cli plan = Codex-style checklist.** `update_plan({ explanation?, plan: [{ step, status }] })`
  with statuses `pending | in_progress | completed`, 1–10 steps, at most one `in_progress`; each call
  replaces the list. The host validates shape only. The snapshot keeps today's shape for the CLI and
  Electron renderers (`in_progress` → `working`; `explanation` → `reason`). `settle` stays for display:
  open steps become Unfinished at turn end, Stopped on cancellation. Removed: declared operations,
  receipt matching (`observeTool`, `matches`, `confirmsSuccess`, `noteFailure`,
  `describeToolFailureArtifact`, `isSubstantiveTool`, `previousBatch`), `resolvePlainCompletion`, the
  plan continuation instruction and retry, the unfinished notice. Kept: approval exemption for
  `update_plan`, plan messages omitted from saved history, `waitForInput`, display `settle`.
- **Mixed `ask_user_input` batch guard stays, independent of the plan (AR4 B3).** The runtime hands a
  batch containing a host-owned call back whole, and agent-cli only handles `ask_user_input`, so a
  batch mixing it with other calls must still fail before the user is asked. Move the check out of
  the plan-only boundary hook so it applies to every turn where `ask_user_input` is offered; without
  a prompt the tool is not offered, a stray call gets an ordinary tool error, and the turn must not
  fail (AR5 note 1). `settle`'s reason becomes "The turn ended before all steps were marked
  completed." (AR5 note 3)
- **Rejected-text fallback removed (AR4 N3).** Under `'final_text'` it is reachable only for
  truncated text after an answered interaction and would print that text with exit 0; remove
  `extractRejectedTextResponse` and its three uses so such a turn fails.
- **CLI checklist renderer (AR4 B2).** Whole-list replacement can rename or remove steps at the same
  position; `turn-executor.ts` compares labels too and prints the full list when the step count or any
  label changes. Electron re-renders the snapshot and needs no change.
- **Prompt (agent-cli):** keep going until the task is done; a reply without a tool call ends the
  turn and is shown exactly as written, so say what was produced and where, or what remains if the
  work cannot continue. Plan line in Codex terms: use `update_plan` for multi-step work, not for
  simple requests; mark steps as you go; pair plan updates with real work.
- Unchanged from before: full built-in map without `ask_user_input` when no prompt; no trimmed
  compare; streaming prints the accepted reply once; local llm-runtime checkout (publication and the
  dependency bump stay with the user).

## Risks

- Weaker models may end early without the gate (FreeHand reports weaker models doing better with
  structured harnesses). Watch: the live multi-step task. If gemma ends without completing it in 2 of
  3 runs, report to the user with the transcripts; do not re-add gates in this story.
- Removing tests: the deleted e2e scenarios only assert gate behaviour the user chose to drop; the
  remaining scenarios cover direct answers, history without plan metadata, read permission and the
  Electron card.

## Phased Tasks

### 1–3. Plain final reply, human-input map (done; see above)

- [x] Probe, llm-runtime `'final_text'`, agent-cli wiring, tests and docs.

### 4. llm-runtime: no control tools under `'final_text'`

Milestone llm-runtime `912b96a`: `npm run check`, `npm test` 304/304, `npm run build`.


- [x] `src/completion-loop.ts`: internal option to skip control tools; contract variant chosen from
      the request's tools in `mergeCompletionLoopSystemPrompt`.
- [x] `src/prompt-contracts.ts`: contract text without `final_answer`; header comment.
- [x] `src/runtime.ts`: set the option for `'final_text'`; `injectToolGuidance` picks the variant from
      the resolved tools.
- [x] Tests: under `'final_text'` no `final_answer`/`blocked` in any request's tools and the no-tool
      contract in the system prompt on the first and second model call; a `final_answer` call still
      completes and a `blocked` call fails; a host tool named `final_answer` is still rejected;
      default mode keeps both tools and today's text.
- [x] Docs: README Completion (including "the runtime still injects `final_answer` and `blocked`"), CHANGELOG, `.wiki/concepts/system-prompt-schema.md`,
      `.wiki/features/src-completion-loop.md`, `.wiki/concepts/generate-vs-complete.md`.
- [x] `npm run check`, `npm test`, `npm run build`.

### 5. agent-cli: checklist plan and turn-ending prompt

Verification: `npm run check`, `test:unit` 214/214, `live-turn-progress` 9/9 (CLI and Electron),
`plain-final-reply` e2e 4/4, Ollama copy of the live e2e 4/4. `agent-cli.e2e` live Gemini scenarios
still fail with 402 (credits), as at baseline. Departure: the mixed-batch CLI scenario became the
no-terminal case (a stray `ask_user_input` gets a tool error and the turn continues), because e2e
runs have no TTY and so no `ask_user_input`; the guard itself is covered by a unit test and Electron.


- [x] `core/turn-plan.ts` rewrite; `core/agent-runtime.ts` gate and fallback removal, generalized
      mixed-batch guard; `core/agent-files.ts` prompt; `cli/src/turn-executor.ts` renderer labels.
- [x] Unit tests for the checklist (valid list, two `in_progress` rejected, replacement, settle) and
      prompt wording.
- [x] `tests/e2e/live-turn-progress.e2e.test.js`: adapt direct answer (no control tools offered),
      history without plan metadata, read permission, revision (replacement with changed labels and
      explanation, covers B2) and the Electron card; keep the mixed clarification batch; drop the
      receipt/evidence scenarios (:151, :171, :234, :265, :282, :295, :315, :337, :361, :377); add:
      plain reply with open steps prints the reply and shows Unfinished (streaming and stream-off),
      invalid list and two `in_progress` rejected, plan updates add no model calls. Run with
      `npm run electron:build && npx vitest run tests/e2e/live-turn-progress.e2e.test.js`.
- [x] `README.md`, `.wiki/flows/chat-turn-lifecycle.md`; superseded notes on the live-turn-progress
      REQ, plan and test spec; rebuild `bin/agent-cli.js` and Electron.
- [x] `npm run check`, `npm run build`, `npm run electron:build`, unit and scripted e2e.

### 5b. Prompt fixes from live evidence (2026-12-09)

Live gemma4:e4b runs showed two prompt regressions; both fixes were measured in scratch builds first.

- Removed "Keep `ask_user_input` calls in their own responses." (added by b50c450): without a
  terminal the tool is not offered, yet gemma called it in 3/4 "Plan a trip." turns with the
  mention and 0/4 without. The mixed-batch guard still fails such a batch when the tool is offered.
- Added "For `shell_cmd`, pass the program alone as `command` and each argument as a separate item
  in `parameters`.": added on a misread measurement (corrected by VR): the "passes" counted were
  no-ops, because gemma wraps the `-e` code in literal quotes. The line moves gemma from honest
  ENOENT failures back to the pre-story split form, which exits 0 without checking anything.
  First user decision (2026-12-09): revert. Without the line gpt-6-luna also sent the whole command
  line (ENOENT, reported honestly, 1/1). Second user decision (2026-12-09), on that evidence: ship
  the reworded line "…each argument as a separate item in `parameters`, exactly as the program
  should receive it: no shell runs, so do not add shell quotes." Measured on that exact prompt:
  gpt-6-luna real check 2/2; gemma 1 real, 4 exit-0 no-ops of 5, accepted as a model limit. The underlying gap stands: llm-runtime's workspace hint never
  reaches `complete()` runs because `injectToolGuidance` keeps only the loop contract when it is
  present (pre-existing; a follow-up, not changed here).
- [x] `core/agent-files.ts` prompt and `tests/unit/agent-files.test.js`.
- [x] CR4 finding 1: turns that offer `ask_user_input` (interactive CLI, TTY one-shot, Electron) get
      one system line asking for it on its own, since the runtime's human-input hint never reaches
      `complete()` runs; turns without the tool are not told about it.
- [x] llm-runtime review nits: `generate()` contract test, no-control-tools mutation recovery text,
      wiki and header notes.

### 6. Live

- [x] Run `.docs/tests/test-plain-final-reply.md` (2026-12-09, llm-runtime 756a6d7). Builds:
      scenarios 1, 2 and 4 on c3ad756/5ae6955 (first `shell_cmd` line; 5ae6955 only adds a line
      when `ask_user_input` is offered, so non-TTY runs are unaffected); Scenario 2 rerun r1..3 on
      the build without any line; final Scenario 3 rows on scratch `varF`, whose prompt is identical
      to 5de1ed6 (shipped). Scenarios 1, 2 and 4 make no `shell_cmd` calls, and the shipped prompt
      differs from both measured prompts only in that sentence.

Results (scratch harness `live.sh`, `multistep.sh`, `world.sh`; Azure about 11 billed turns):

| Scenario | gemma4:e4b | gpt-6-luna |
|---|---|---|
| 1 direct turns (receiver + sender) | 10/10: exit 0, stdout = saved reply, 1 assistant text, `finish_reason=stop`, 0 control calls; marker 10/10 | 4/4, same; marker 4/4 |
| 2 question without terminal | 3/3 exit 0, question in stdout, 0 `ask_user_input` calls; rerun without the `shell_cmd` line 3/3 (r2 invented a `user_input` tool, got an unknown-tool error, then asked in its reply). Before the prompt fix: 3/4 stray calls, each answered with a tool error, exit 0 | 1/1 |
| 3 multi-step task | file updated in every run; on the builds before the shipped wording the requested check never really ran (0/27, VR finding). Gemma either sent the whole command line as `command` (ENOENT, reported as a failure) or passed the `-e` code wrapped in literal quotes, which node evaluates as a string and exits 0 regardless of the version, and then claimed confirmation. Exit-0 no-op / honest failure per build: pre-story 8/0 of 8; story before the `shell_cmd` line 3/5 of 8; with the line 3/0 of 3 (scratch 5/0 of 5); with the shipped "no shell quotes" wording 4 no-op, 1 real of 5. Without any line (revert build): 2 no-op, 1 ENOENT of 3. No model planned; checklist never on stdout | real check 1/1 with the first line, ENOENT 1/1 without a line, real check 2/2 with the shipped wording (5de1ed6, prompt identical to the measured build) |
| 4 llm-router `direct-handoff` | 2 worlds × (message + follow-up) reach `== done ==`, exit 0 | mixed world (Azure sender, gemma receiver) 2/2 |

Earlier baseline for comparison (9f47813): `<world>pass</world>` reached stdout 0/5; with plain
replies accepted but `final_answer` offered, gemma receivers ended through it 7/8.
