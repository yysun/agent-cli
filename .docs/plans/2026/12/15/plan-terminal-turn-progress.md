# Terminal turn progress

> The single-row limit is superseded by [completed activity summary](../../../../reqs/2026/12/15/req-completed-activity-summary.md).

Base `b9f4cca651c7107c5a105960e2e9f81f210ecd7a`, clean checkout. One reversible CLI display change. No one-way changes.

## Approach

Keep a monotonic clock per turn in the existing pending display. Draw one width-bounded row from fixed activity labels and numeric progress. Update from existing turn callbacks. The clock includes time spent answering prompts, while redraws pause. Verbose calls can end mid-line, so defer their tool indicator until a real wait and start it on a fresh line. Avoid a flash between fast calls and results. Keep the non-TTY and stream-off gates. No runtime or provider work.

## Phased Tasks

### 1. Show activity without disturbing the transcript

- [x] Update cli/src/pending-display.ts and cli/src/turn-executor.ts for elapsed time, activity, step position and tool progress, including cleanup around diagnostics, input and settlement.
- [x] Cover clock, width, lifecycle, prompt and cleanup behavior in unit tests. Retain diagnostic ordering and pipe checks. Add a built CLI test with delayed local responses and a slow tool.
- [x] Update the Run section and the three wiki pages listed in the requirement. Regenerate bin/agent-cli.js via npm run build.

### 2. Verify the terminal contract

- [x] Run npm run check and the full unit suite.
- [x] Execute test-terminal-turn-progress.md, including a real terminal check and the offline E2E suite. Use synthetic loopback responses only. No live model needed.

## Review

AR passed: no blocking architecture flaws

AR risk: low — isolated, reversible TTY rendering through existing callbacks. No new runtime contract or terminal dependency.

AR review round: 1; reviewer: not applicable

The existing display can own the timer and erase controls. The executor already receives tool calls, results and plan snapshots. A delayed row protects fast verbose pairs and a pseudo-terminal run checks shared stdout and stderr.

Milestone `24a02c1` built successfully. The 67 focused unit tests and staged whitespace check passed.

The initial 198 unit and 32 offline E2E tests passed. The macOS pseudo-terminal then showed that a 1.1 s verbose command lost its activity line. A timer trace showed a queued assistant event cleared the timer in the same millisecond as the tool start, even though it printed nothing. Milestone `14dc81a` clears only for visible diagnostics. The focused regression failed before the change and passed after it. Extended built CLI coverage to verbose mode.

CR fixed: kept verbose tool activity across silent model events; rerun result passed

CR risk: low — changes remain in transient CLI display code. The review covered the full diff from the story base, the bundled entry point, output ordering, cleanup, documentation and regression coverage.

CR review round: 2; reviewer: not applicable

After the fix, npm run check and all 198 unit tests passed. No separate integration suite is defined. All 33 offline E2E tests and the real macOS pseudo-terminal check passed. The scripted provider used loopback access because the sandbox blocked local binding. No live provider calls.
