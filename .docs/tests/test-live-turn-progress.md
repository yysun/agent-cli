# Live turn progress acceptance

> Superseded in part by [req-plain-final-reply](../reqs/2026/12/09/req-plain-final-reply.md): the checklist is now model-maintained (`update_plan` with the whole list and statuses); steps are not matched against tool results, a plain reply with open steps ends the turn and is printed, and the unfinished notice is gone.

Use disposable workspaces and a scripted OpenAI-compatible loopback fixture. Keep synthetic provider configuration and fixture content local. Exercise the linked `llm-runtime` 0.10.0 package through the built CLI and the Electron main/preload/renderer entry points. Check the provider request history for round count and replayed tool protocol.

```sh
npm run build
npm run electron:build
./node_modules/.bin/vitest run tests/e2e/live-turn-progress.e2e.test.js
```

1. Ask a direct question with a prescribed exact answer. Expect one provider request, the exact answer, no checklist, and no added follow-up text.
2. Ask the agent to update a fixture package and verify it. Script `set` plus the first substantive action, then `advance` in the next action batch. Assert the initial plan precedes the work, the file is updated, and a deliberately failing verification command leaves verification unfinished. The answer explains the failure and ends with one concrete next step. Inspect stdout, stderr, optional stream tracing, and the saved chat for their respective contracts. Send a follow-up and verify the mixed assistant message replays real tool calls and results with only plan metadata removed. Repeat with a passing command and a separate final advance; verify the extra round budget.
3. Exercise ask mode with a mixed plan/action batch. Confirm only the real tool prompts and that denial prevents execution and leaves no completed step. Test read mode with a read-only plan and rejected write and confirm the permission outcome is unchanged.
4. Revise after a failed tool and retain completed work. Check the safe explanation, status and successful recovery. Try completion from missing evidence, a mismatched category, a wrong command or file target of the same category, a different working directory with significant whitespace, a relative read resolved into a skill directory, a nonzero exit, or malformed batch. None can produce completion. Replay a successful receipt followed by malformed arguments in both streaming and stream-off modes. Clarification shows waiting and does not provide completion evidence. A mixed host-input batch fails before prompting or executing work.
5. In the Electron transcript with verbose off, check that one checklist updates in place, displays distinct text for completed and unfinished work, and survives turn settlement including a denied action. A new turn or chat switch clears the prior transient plan. Confirm saved state can be reopened or resumed without stale plan instructions or metadata tool messages.
