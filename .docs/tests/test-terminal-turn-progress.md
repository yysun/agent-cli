# Terminal turn progress scenarios

Build the CLI and use fresh temporary workspaces with the local scripted provider. Run the offline E2E files using `./node_modules/.bin/vitest run tests/e2e --exclude tests/e2e/agent-cli.e2e.test.js`.

1. With streaming enabled, run the built CLI with a terminal-like stdout. Script a plan-only round, delay the next reply past one second, issue a slow Node command and return an exact final reply. Check advancing time, plan position, tool activity and result count, resumed waits and one clean final answer. Check the number of model rounds and inspect saved chat and trace for display leakage.
2. Repeat the slow command with verbose diagnostics in a real pseudo-terminal. Confirm the call, transient activity, result and final answer stay legible in order. No leftover indicator after the answer.
3. Pipe the answer to a capture and repeat with a terminal-like stdout and --stream-off. Expect exact stdout and no progress frames in either case.
