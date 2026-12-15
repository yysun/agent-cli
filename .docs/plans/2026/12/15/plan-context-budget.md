# Budget coding context

Base 7ff05433b3db67d027be7ebd4d24b8518e074cbf. Requires the linked runtime prepare-messages build. Compaction is a reversible request view. No migrations or one-way changes. No new dependencies. Roll back this consumer before the hook.

## Phased Tasks

### 1. Bound the message view

- [x] Implement a pure core/context-budget.ts policy with unit tests. Default to 32,000 estimated message tokens (one per three UTF-8 JSON bytes, rounded up, excluding later hints, tool schemas and provider framing). This heuristic provides a deterministic bound, not a model-specific window guarantee. Keep small inputs unchanged. Preserve all system instructions, latest user, current ask_user_input exchanges and newest active tool batch. Shorten oversized tool bodies with marked head/tail excerpts. Prefer recent work, remove older exchanges as complete units and label omissions without promoting untrusted content. Reject impossible limits with actionable feedback. Check large Unicode inputs, multi-call batches and 50 rounds.
- [x] Wire prepareMessages into core/agent-runtime.ts, avoid orphaned leading results at the history count boundary and retain full persistence. Expose one positive integer --context-budget and AGENT_CLI_CONTEXT_BUDGET via existing config, workspace and CLI paths, flag winning. Different model windows justify the override. Update help, README and .wiki/flows/chat-turn-lifecycle.md. Build the tracked CLI bundle.
- [x] In phase 1, preserve completed work if a required batch itself exceeds the budget after execution. Buffered completion throws with recovery messages. Streaming returns a failed event after the original tool events. Identify the local budget failure without matching provider error strings. Use the existing persist-before-assert path for a failed turn with completed work in core/agent-runtime.ts and cli/src/turn-executor.ts as needed. Avoid duplicate results or changing unrelated failures. Report the budget error and stop. In phase 2 check both modes and resume.

### 2. Exercise real turns

- [x] Add scripted provider E2E coverage in tests/e2e for both modes, constrained tool follow-ups, intact storage and resume plus preflight overflow. Run focused checks.
- [x] Run check/build, full unit and offline E2E suites against the linked runtime. Measure the long fixture's request reduction, including any loss of older context. No live model required.

AR fixed: added recovery for post-mutation budget overflow and a both-mode resume scenario; rerun result passed (non-low, round 2, reused reviewer). Built with linked runtime a671333. All 14 focused tests passed. The existing executor already saves returned messages before asserting status. Added the budget failure path to core and updated the configuration wiki's allowlist.

Milestone b67a45a passed focused checks and build. Full suites and size measurement follow.

CR passed: no major findings (non-low, round 1, reused reviewer). Typechecks and builds passed. Runtime 356 tests, CLI 192 unit and 30 offline E2E passed. The CLI exercised the linked built runtime in both modes with a loopback provider. No live inference.

A further 50-turn chat through the built CLI alternated streaming and buffered requests. Exactly 100 model requests and 50 real reads, every ID paired and all 200 messages intact on disk. Final view included 46 excerpts and four full results.

On the 50-batch unit fixture (two log results per batch), compaction started at round 8. Final JSON shrank from 617,769 to 93,800 bytes (84.8% reduction), 37 batches retained, 72 excerpts. Across all rounds message bytes fell 71.8%. These are input selection measurements only, not provider token usage.
