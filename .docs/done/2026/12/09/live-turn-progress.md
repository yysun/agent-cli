# Live plans and explanations

## Summary

CLI and Electron show the current turn's plan and distinguish verified steps from revised, unfinished, or stopped work. A step can finish after the runtime confirms its declared operation. Revision and failure explanations appear with progress. The final-answer prompt asks for one concrete next step when useful and preserves exact-output requests.

## Verification

- `npm run check` and `npm run electron:build` passed.
- `npm run test:unit` passed all 201 tests.
- All 16 [scripted entry-point scenarios](../../../../tests/test-live-turn-progress.md) passed through the built CLI and real Electron application. The independent reviewer replayed denial, in-place updates, chat reset, clarification and reload on the final build.
- A separate single-file lookup returned the exact answer with two scripted rounds and no plan. The direct answer used one round. The package update and verification used four rounds with planning and three in the baseline.

## Notes

Plan snapshots and metadata are turn-local. The terminal writes progress to stderr. No chat migration, new runtime dependency, or provider change is required. The model behavior and timing measurements are from a local loopback fixture. Live-provider plan and next-step adherence remain unmeasured.

## Final verification result

VR passed: all acceptance criteria complete. (1) Serialized set+work batches provide a 2–5 step plan before actions, simple turns stay direct, and real approvals/read permission remain in force. (2) Actual receipts match tool, resolved target, and normalized argv; failed, unrelated, malformed and denied work remains unfinished, and clarification resumes. (3) Revision/failure explanations render, conditional final-next-step guidance is shipped, and the exact scripted answer is untouched. (4) One Electron card updates with verbose off; CLI progress stays on stderr, the final answer ends merged output, and filtering preserves real tool history without persisting plans or traces. (5) Busy package turn uses four vs. three scripted rounds and direct uses one. I independently reran the real Electron denial/stable-card/chat-reset/clarification/reload scenario on the final build; passed. All AP tasks checked, final builds and 201 unit/16 entry-point scenarios evidenced; live provider adherence remains outside the scripted trial. VR risk: non-low — runtime, approvals, IPC and history. VR review round: 1; reviewer: reused.
