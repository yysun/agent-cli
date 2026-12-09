# Done: turn ends on the plain reply; the plan is a checklist

## Summary

agent-cli turns now end the way Claude Code, Codex, Copilot and FreeHand end them: a reply without a
tool call ends the turn and is printed exactly as written, saved once. That lets llm-router (which
owns sub-agent orchestration) drive agent-cli (which owns the task and the turn) like its other
agents: `@mention` lines and `<world>pass</world>` now survive to stdout.

- **llm-runtime** (`8c780cb`…`7da94b5`): `defaultTextResponseMode: 'final_text'` accepts a
  non-truncated plain reply as the final answer, offers no control tools (`final_answer`,
  `blocked`), and injects a loop contract whose wording follows the tools offered on every call
  ("When the task is done, reply without calling a tool: that reply ends the turn…"). Stray control
  calls are still handled, reserved names stay protected, and other modes are unchanged.
- **agent-cli** (`5eb1785`…`c383d03`):
  - passes `'final_text'`;
  - withholds only `ask_user_input` when no prompt can answer, so a question becomes the reply;
  - removes the rejected-text fallback, so truncated text fails instead of printing.
- **Plan:** the receipt-matching plan (b50c450…9f47813) became a Codex-style `update_plan`
  checklist. It holds the whole list of steps with statuses, is display only, and its open steps show
  as Unfinished at turn end. The CLI reprints a replaced list. The mixed-batch `ask_user_input` guard
  stays, for turns that offer the tool.
- **Prompt:**
  - "Keep going until the task is completely resolved";
  - "a reply without a tool call ends your turn";
  - a `shell_cmd` argument line;
  - the `ask_user_input` instruction only when that tool is offered.

## Verification

- llm-runtime `npm test` 305/305, `npm run check`, `npm run build`.
- agent-cli `npm run check` and `test:unit` 214/214.
- Scripted e2e, CLI and Electron: `live-turn-progress` 9/9 and `plain-final-reply` 4/4.
- The Ollama copy of the live e2e passes 4/4. The live Gemini `agent-cli.e2e` scenarios still fail
  with 402 (credits depleted), as at baseline.
- Live runs (plan section 6), all exit 0:
  - direct turns: gemma4:e4b 10/10 and gpt-6-luna 4/4, stdout equal to the saved reply, no control
    calls, marker present in 14/14 (before: 0/5);
  - question without a terminal: 4/4;
  - llm-router `direct-handoff` worlds: 3/3 with follow-ups;
  - multi-step check: gpt-6-luna ran the real check 2/2 on the shipped prompt. gemma4:e4b mostly
    sends a quoted no-op, which is accepted as a model limit (user decision).
- Reviews:
  - AR passed in round 5;
  - CR passed in rounds 3–5;
  - VR passed in round 2.

### Final VR result

VR round 2: plain final reply (agent-cli c383d03, llm-runtime 7da94b5)

All acceptance criteria are complete; criterion 8 now passes under your annotated decision. The live record still has three text errors that understate gemma's result or misstate which build was measured. They don't change any verdict, but they should be corrected in DD, since the REQ annotation is now false.

Every AP task is checked, including 5b and 6, and both working trees are clean. agent-cli unit tests pass 214/214 and the scripted e2e tests pass 13/13 on HEAD. I re-scored the raw scratch files myself: I opened every `shell_cmd` call and its result instead of relying only on the `shellcheck2.js` labels, and ran `shellcheck2.js` as a cross-check, which agreed.

**What the shipped prompt is and where it was measured:**
- The prompt line at `core/agent-files.ts:57` (5de1ed6) is byte-identical to the one measured: the build `varF/bin/agent-cli.js` is byte-identical to the current `bin/agent-cli.js` (`cmp`), and its `node_modules/llm-runtime` points to the local checkout.
- One caveat on that build: it was last written at 10:03:56, after the gemma runs `M-ollama-varF-1..5` (10:00–10:01). The gpt-6-luna runs (10:04) definitely used the shipped build. The gemma runs most likely did too, but the file times can't prove it.
- The unit test pins the new line (`agent-files.test.js:201`).

**Criterion 8, live: complete** (per the REQ annotation: gemma accepted as a model limit; gpt-6-luna must pass).
- **Multi-step task, gpt-6-luna:** `M-azure-varF-1` and `-2` both pass `["-e","process.exit(require('./package.json').version==='2.0.0'?0:1)"]` unquoted and get `exit_code: 0`. Version is 2.0.0, each chat has one final assistant text, there are no error lines, and no checklist text reaches stdout. Real check 2/2.
- **Without the line (`M-azure-rev-1`):** gpt-6-luna sent the whole command line as `command` and got ENOENT, which it reported honestly. That supports shipping the line.
- **Gemma on the shipped prompt (`M-ollama-varF-1..5`):** 1 real check (`varF-4`) and 4 exit-0 no-ops (code wrapped in literal quotes), with the file updated every time.
  - Revert build (`M-ollama-rev-1..3`): 2 no-ops and 1 ENOENT.
  - These are accepted as a model limit by your decision.
- **Router turns (bullet 1) and the `direct-handoff` worlds (bullet 3):** unchanged from round 1 and still complete. Whether that evidence holds on the new prompt is discussed below.

**Do the Scenario 1, 2 and 4 results still stand on the 5de1ed6 prompt?** Yes, with one note.
- The two prompts differ by one sentence, and it is about `shell_cmd` only.
- Scenario 1 and 4 turns make no tool calls at all: no tool calls were saved in `L-*-receiver/sender-1..5` or in either agent's chat in the `W-*` worlds.
- Scenario 2 brackets the shipped prompt from both sides:
  - `L-ollama-sender-f1..3` (first `shell_cmd` line): 3/3 ended with the question in stdout, 0 `ask_user_input` calls.
  - `L-ollama-sender-r1..3` (no line): 3/3 ended with stdout equal to the saved reply, 0 `ask_user_input` calls.
- The note: `r2` invented a `user_input` tool, got an `unknown_tool` error, and still ended with a plain reply asking for the details. That meets the spec ("no `ask_user_input` call; a question, if asked, is in stdout"), but the record doesn't mention it.

**Criteria 1–7: complete.** Same evidence as round 1. 5de1ed6 changes only one prompt sentence and its unit test.

**Record corrections to make in DD (none changes a verdict):**
1. The REQ annotation (`req-plain-final-reply.md:68`) says gemma "never ran the check correctly on any build". That is false: `M-ollama-varF-4` ran the real check on the shipped prompt.
2. The plan's section 6, scenario 3 row says "the requested check never really ran: 0/27 across all builds", but the same row then lists "1 real of 5".
   - The 0/27 covers only the earlier builds; say so.
   - Also name the "extra 'no shell quotes' clause" as the shipped wording.
3. The section 6 heading still says the CLI was built at c3ad756/5ae6955. Name the build each scenario used (the earlier line for scenarios 1, 2 and 4; varF, identical to 5de1ed6, for the final scenario 3 rows), and add the `r1..3` Scenario 2 runs, including `r2`'s invented `user_input` call. "Azure about 10 billed turns" is now about 11.

VR passed: all acceptance criteria complete
VR risk: non-low — changes how turns end across two repositories; gemma4:e4b still reports a check it didn't actually run (4/5 on the shipped prompt), accepted as a model limit. The interactive `ask_user_input` line and the shipped prompt for scenarios 1, 2 and 4 were not measured live, only bracketed by the runs either side.
VR review round: 2; reviewer: reused

(The three record corrections above are applied in this DD commit.)

## Notes

- **Publishing is yours.** agent-cli pins `llm-runtime` 0.10.0, which lacks `'final_text'`; it
  works here through the local checkout link. Bump and publish llm-runtime (CHANGELOG
  `[Unreleased]` is ready), then bump agent-cli's dependency.
- **Follow-up (pre-existing, not changed here):** `injectToolGuidance` in llm-runtime keeps only the
  loop contract when one is present, so its workspace-tool and `ask_user_input` hints never reach
  `complete()` runs, and the `shell_cmd` description ("The shell command to execute") invites a
  whole command line. agent-cli works around both in its prompt. A runtime fix would also change
  rlpCRM's prompts.
- **Unmeasured:** the `ask_user_input`-on-its-own line in interactive CLI and Electron turns. A mixed
  batch still fails the turn with "Ask for clarification in a separate tool call."
- Electron shows a plain reply once it is accepted, not token by token.
- A non-stream turn after a truncated draft can save that draft in history (pre-existing), and
  repeated truncation can use up to 24 model calls before failing.
- Superseded: `req-live-turn-progress.md`, `plan-live-turn-progress.md` and
  `test-live-turn-progress.md` carry superseded notes. There is no `.docs/README.md` index.
