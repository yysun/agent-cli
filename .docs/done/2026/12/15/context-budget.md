# Budget coding context

## Summary

In `b67a45a`, added an estimated message budget and local compaction for coding tasks, including recovery when completed work exceeds the next request limit.

## Verification

AR fixed: added recovery for post-mutation budget overflow and a both-mode resume scenario; rerun result passed

AR risk: non-low — public completion hook, default context budget and transcript recovery.

AR review round: 2; reviewer: reused

CR passed: no major findings

CR risk: non-low — public completion hook, default context selection and recovery of tool execution evidence.

CR review round: 1; reviewer: reused

VR passed: all acceptance criteria complete

VR risk: non-low — public completion hook, default context selection and recovery of tool execution evidence.

VR review round: 1; reviewer: reused

**llm-runtime** — Both completion modes prepare detached snapshots on each iteration, including retries. Boundary callbacks see the prepared request. Canonical history, approval and completion evidence remain intact. Invalid, rejected or cancelled preparation stops before dispatch. The linked CLI exercised the built public entry.

**agent-cli** — The configurable 32,000-token estimate preserves required instructions, active answers and tool groups. Both modes retained completed writes exactly once after overflow and recovered full history on resume. Small inputs stayed unchanged.

The 50-batch fixture shrank from 617,769 to 93,800 message bytes, retaining 37 batches and excerpting 72 results. The 50-turn CLI run made 100 scripted requests, preserved tool pairing and saved all 200 messages with 50 full results. These measurements cover message bytes. No live inference ran.

All plan tasks complete. AR and CR passed. Both builds and checks passed, with 356 runtime tests, 192 CLI unit tests and 30 offline E2E tests.

## Notes

The CLI needs the linked runtime built with `prepareMessages`. The estimate excludes later tool guidance, schemas and provider framing. Increase `--context-budget` to replay more saved history.
