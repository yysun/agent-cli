# Completed activity summary scenarios

Build the CLI, use temporary workspaces and a scripted loopback provider. Run `./node_modules/.bin/vitest run tests/e2e --exclude tests/e2e/agent-cli.e2e.test.js` and exercise a real pseudo-terminal.

1. In both normal and verbose streamed terminal modes, issue a batch with repeated reads and a failing command. Delay the next provider reply across animation ticks. Check one grouped summary with a visible failure, the continuing spinner and unchanged cumulative count. A plan-only round must preserve the summary.
2. Follow with a file operation and a direct successful Node test. The old summary clears. Check the new result, one exact answer, the expected number of requests and no summary text in messages or stream traces. Check exact piped and stream-off replies.
3. With shared terminal stdout and stderr run fast batched tools and a final reply. Inspect the raw output for color and the rendered terminal after erasures for intact diagnostics, a single answer and no stale rows. Check prompt and interruption cleanup with deterministic unit tests.
