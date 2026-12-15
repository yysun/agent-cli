# Terminal turn progress

> The single-row limit is superseded by [completed activity summary](req-completed-activity-summary.md).

A developer waiting on a coding turn sees dots or a blank line after a plan update. In five ChatGPT runs the turns took 39–54 seconds apiece and each final answer arrived in one chunk. The terminal should tell the developer what is happening and how long the turn has taken, even with a buffered provider.

## Acceptance

- [x] A streamed turn on a terminal shows a moving, single-line activity indicator and elapsed turn time that advances during silence and survives changes of activity. It fits narrow terminals.
- [x] Both normal and verbose runs distinguish model waits from long tool activity. Show the current step when supplied and progress through tool results, including when a plan update is the only action. Keep arguments and model-provided labels out of the indicator.
- [x] Clear the line before prompts, plans, diagnostics and replies. Keep quick verbose tool pairs together. Resume after input or continued work. Leave no frame or timer after completion, cancellation or failure.
- [x] Piped stdout and stream-off turns get no animation. Preserve reply text, tool behavior, stderr diagnostics, history and traces. No extra model requests.

## Boundaries

Only agent-cli terminal feedback changes. No runtime edits, new options, dependencies, saved state, guessed percentages, simulated typing or token streaming. The local clock shows elapsed time, never proof that a provider is responsive. No blocking questions.

The display rules in req-cli-input-ui, plan-cli-input-ui and test-cli-input-ui (May 23) and req-pending-dots-waiting-indicator and plan-pending-dots-waiting-indicator (May 28) are superseded for animation only. Update README.md, .wiki/features/cli-input-ui.md, .wiki/features/cli-entry-and-host-modes.md and .wiki/flows/chat-turn-lifecycle.md.
