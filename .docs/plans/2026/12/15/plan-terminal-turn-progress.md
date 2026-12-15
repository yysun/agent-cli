# Terminal turn progress

Base `b9f4cca651c7107c5a105960e2e9f81f210ecd7a`, clean checkout. One reversible CLI display change. No one-way changes.

## Approach

Keep a monotonic clock per turn in the existing pending display. Draw one width-bounded row from fixed activity labels and numeric progress. Update from existing turn callbacks. The clock includes time spent answering prompts, while redraws pause. Verbose calls can end mid-line, so defer their tool indicator until a real wait and start it on a fresh line. Avoid a flash between fast calls and results. Keep the non-TTY and stream-off gates. No runtime or provider work.

## Phased Tasks

### 1. Show activity without disturbing the transcript

- [x] Update cli/src/pending-display.ts and cli/src/turn-executor.ts for elapsed time, activity, step position and tool progress, including cleanup around diagnostics, input and settlement.
- [x] Cover clock, width, lifecycle, prompt and cleanup behavior in unit tests. Retain diagnostic ordering and pipe checks. Add a built CLI test with delayed local responses and a slow tool.
- [x] Update the Run section and the three wiki pages listed in the requirement. Regenerate bin/agent-cli.js via npm run build.

### 2. Verify the terminal contract

- [ ] Run npm run check and the full unit suite.
- [ ] Execute test-terminal-turn-progress.md, including a real terminal check and the offline E2E suite. Use synthetic loopback responses only. No live model needed.

## Review

AR passed: no blocking architecture flaws

AR risk: low — isolated, reversible TTY rendering through existing callbacks. No new runtime contract or terminal dependency.

AR review round: 1; reviewer: not applicable

The existing display can own the timer and erase controls. The executor already receives tool calls, results and plan snapshots. A delayed row protects fast verbose pairs and a pseudo-terminal run checks shared stdout and stderr.
