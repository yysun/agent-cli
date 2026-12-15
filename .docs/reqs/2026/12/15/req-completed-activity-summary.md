# Completed activity summary

A developer watching a coding turn misses most activity. In five recorded turns, 45 of 47 tools finished within one 125 ms animation tick. The median gap from a batch's last result until the next call or turn end was 10.4 seconds. Use that wait to show what finished.

## Acceptance

- [ ] During the next model wait, streamed TTY runs in both modes show the latest completed batch above the live spinner, elapsed time, plan position and cumulative tool count. Group repeated operations. Keep the summary across spinner ticks and plan-only updates. Replace it when the next tools run.
- [ ] Use green checks for successes and red crosses for failures. Distinguish reads, edits, writes, searches, commands and verified test outcomes. Preserve mixed failures even when detail must collapse. Count actual results, excluding plan updates and input prompts. Never print raw arguments, paths, output or arbitrary tool names in the summary.
- [ ] Yield both rows to diagnostics, prompts, plan output and final text. Clear them on errors and cancellation. Keep narrow terminals readable, verbose traces intact, pipes and stream-off runs free of progress, and saved chats and traces free of display text.
- [ ] No intentional waits, extra timers, model turns or tool calls. A reply or new tool can interrupt the summary immediately. Verify with controlled timing and the built CLI.

## Boundaries

Only agent-cli changes. No changes to llm-runtime, model prompts, tool behavior, persistent formats, configuration or dependencies. No minimum animation duration, synthetic activity or inference of success from command output alone. No blocking questions.

This extends terminal-turn-progress and supersedes the single-row limit in its requirement and plan. Update README.md, .wiki/features/cli-input-ui.md, .wiki/flows/chat-turn-lifecycle.md and .wiki/features/cli-tool-trace-renderer.md.
