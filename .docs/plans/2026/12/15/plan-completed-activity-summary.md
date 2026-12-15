# Completed activity summary

Story base `8bec28ede392d0e3f6888ab744af2f4058017198`. Clean working tree. A reversible presentation change with no one-way changes.

## Approach

Count outcomes in the terminal executor. The CLI receives calls directly and results through the runtime event stream, so a call can precede the previous result. Use the existing ordered model_start event in core/agent-runtime.ts as the end of a result group. No guessed inactivity gap. Share the trace renderer’s result interpretation. Limit output to fixed categories and counts. Recognize direct Node test runs conservatively and keep other commands generic.

Extend the existing display to own both temporary rows. Update the spinner independently and reuse its timer. Reserve the last column, collapse detail to counts on narrow displays, and erase only the rows that were drawn. The next event takes priority over reading time.

## Phased Tasks

### 1. Keep recent work visible during the next request

- [x] Forward the streamed request boundary in core/agent-runtime.ts, aggregate results in cli/src and integrate with turn-executor.ts and pending-display.ts. Preserve nonterminal and verbose contracts.
- [x] Add unit coverage for grouping, truthful success and failure signals, narrow layouts, clearing and immediate progress with no clock advancement. Extend tests/e2e/live-turn-progress.e2e.test.js with scripted batches, terminal output checks and saved evidence.
- [x] Update the README and three wiki pages named in the requirement. Build the tracked executable with npm run build.

### 2. Verify the terminal and execution behavior

- [x] Run npm run check and the full unit suite.
- [x] Execute test-completed-activity-summary.md with the offline E2E suite and a local pseudo-terminal. Compare scripted request counts and inspect the settled terminal. No live model needed.

## Review

AR passed: no blocking architecture flaws

AR risk: low — this reversible CLI display change consumes existing ordered events and does not change the runtime or any public contract.

AR review round: 1; reviewer: not applicable

The prior recording showed starts interleaved with earlier results, so counting from a tool start until the next start would lose data. The existing event stream gives an explicit boundary, and the current display already owns the timer, prompts and erasures. Avoid a new scheduler or persistent history.

Milestone `b531226` built and passed 114 focused unit tests, including the mock-clock check.

CR passed: no major findings

CR risk: low — the complete change since `8bec28e` adds ephemeral counts and TTY rendering. Providers, execution, flags, permissions, dependencies and saved data formats are unchanged.

CR review round: 1; reviewer: not applicable

Checked the ordered stream boundary, result interpretation, narrow widths, timer lifetime, diagnostics, existing output guarantees, generated bundle and living docs. The single-row history now points to this story.

TT passed on Node 22.23.4 with npm run check and 202 unit tests. There is no separate integration suite. ET passed with 35 offline E2E tests and real pseudo-terminal runs in both modes. Both new batch scenarios also passed on Node 24.22.1.
