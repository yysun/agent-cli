# Terminal turn progress

## Summary

Streamed terminal turns show elapsed time, activity, the current plan position and tool result count on one temporary row. Implemented in `24a02c1`. A real terminal check caught a queued model event hiding slow tools in verbose mode. Fixed in `14dc81a`.

## Verification

VR passed: all acceptance criteria complete

VR risk: low — reversible rendering confined to agent-cli, using existing callbacks.

VR review round: 1; reviewer: not applicable

- Clock and width checks covered movement, a minute boundary across a pause, narrow widths down to two columns and a single timer.
- Both normal and verbose built CLI runs showed Step 2/2 after a plan-only response, a slow command and a return to model waiting with one tool result. Exactly three scripted requests were made in each run.
- In a macOS pseudo-terminal, the timer advanced from 1s to 2s during a 1,144 ms command. Its result replaced the transient row and the final reply appeared once. Unit tests covered fast call pairs, prompts, cancellation and error cleanup.
- Piped and stream-off output stayed exact. Saved messages and traces contained no progress frames. The display only uses fixed activity labels and numeric progress.

All plan tasks complete. AR and CR passed. On Node 22.23.4 with llm-runtime 0.12.0, the build, checks, 198 unit tests and 33 offline E2E tests passed.

## Notes

The elapsed clock includes human input time and pauses the animation during prompts. All model responses were scripted locally. No live provider, package release or runtime changes were needed.
