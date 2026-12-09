# Live reports for multi-step turns

> Superseded in part by [req-plain-final-reply](../../../reqs/2026/12/09/req-plain-final-reply.md): the checklist is now model-maintained (`update_plan` with the whole list and statuses); steps are not matched against tool results, a plain reply with open steps ends the turn and is printed, and the unfinished notice is gone.

Story base `e15d34f6c8d84e525f297b59dfb58f384434b5f9`.

Use one turn-local `update_plan` metadata tool in the existing runtime, with an ordered checklist and a single active step. Model proposals create, advance or revise work. Each step declares one required operation with its tool and target. For shell work, include the exact executable, arguments and working directory. For a workspace search, include its root and pattern. Auxiliary calls can share a step. The host compares the actual invocation to that operation before admitting an advance, and requires no failed or unverified substantive attempts in the step. The checklist only displays the public label and outcome. A checkmark confirms the declared operation ran successfully. Keep completed work on revision and retire replaced work with a short reason. Use the next completed-model boundary to read settled preflight failure artifacts for the previous batch in both completion modes, avoiding guesses from truncated responses. Reject mixed plan/work plus `ask_user_input` batches before they can reach host input handling. Use the existing host lifecycle to settle failure, cancellation and clarification. Status is derived in memory from accepted proposals and observed execution. Plan events and metadata tool messages are omitted from durable history.

Apply approval exemption only to the host-owned metadata tool. Real actions keep the complete existing approval batch semantics. A batched plan executes before the following substantive tool once the runtime approves the batch. If the initial batch is denied, no checklist or work from that batch runs. An existing checklist settles on later denial. Existing tool execution and validation remain responsible for the work. A final plan advance may require one extra model round because terminal handoffs must stand alone. Add next-step guidance to the common final-answer prompt; keep it in the existing user-facing reply.

No schema, dependency or user configuration changes. The main risks are classifying a failed command as successful, a tool error bypassing result observation, filtering out real assistant tool calls from mixed history, and making users approve a progress update. Cover all four with deterministic fixtures. Use the installed runtime with a scripted loopback provider to verify integration without a separately billed model. The scripted fixture establishes execution order and budgets; prompt adherence across live models remains an open measurement.

## Phased Tasks

### 1. Confirm the integration and build shared progress

- [x] Probe installed 0.10.0 with the production adapter seam. Confirm serial metadata/action execution in a batch, pre-execution batch approval, rejection without side effects, tool result shapes, and metadata tool choice under read-only permission. Stop and revisit the design if existing runtime hooks cannot preserve these behaviors.
- [x] Implement ordered, bounded plan proposals and receipt-driven advancement in `core`, with shared adapter hooks for streaming and non-streaming turns. Cover malformed batches, result failures, lifecycle settlement and durable-history filtering.
- [x] Update built-in guidance for useful plans, evidence, short explanations and a conditional final next step. Publish terminal progress before accepted streamed answer text to keep terminal narration out of the final reply.

### 2. Show progress in both clients

- [x] Render plan changes through CLI stderr outside tool diagnostics and preserve stdout. Render one accessible updating Electron checklist independent of verbose mode; preserve its terminal state through transcript recovery after cancellation or failure, and clear it on a new turn or chat switch.
- [x] Document behavior in `README.md`, and rebuild the tracked CLI entry point.
- [x] Verify the outcomes in `.docs/tests/test-live-turn-progress.md` through the built CLI and Electron, and run the existing unit suite.

## Architecture review and first probe

AR fixed: the revised plan covers Electron recovery, mixed clarification, settled preflight evidence and mixed-message history. Rerun result passed.

AR risk: non-low — coordinates runtime evidence, approvals, cancellation and saved history.

AR review round: 2; reviewer: reused.

Installed-runtime loopback probe passed. Ask approval preceded metadata and file work, denial executed neither, and read mode executed the metadata while rejecting the write. The probe used the actual streaming and complete entry points with synthetic responses.

## Implementation milestone

`b50c450` implements shared progress, both displays, next-step guidance and the built entry point. Syntax and build checks, the Electron build, and 10 scripted CLI/Electron scenarios passed before the milestone commit.

CR round 1 reproduced false completion after a same-category file write or command. Require the declared file/search target or exact shell invocation and publish terminal progress before the streamed reply. The revised architecture passed round 3 with the same reviewer. The CLI syntax/build check, Electron build, and 12 scripted entry-point scenarios passed after the correction.

CR round 2 reproduced a successful shell invocation in a different directory whose name had a trailing space. Preserve those path bytes, and compare filesystem proof to returned resolved paths so a skill-relative read cannot satisfy a workspace target. Build checks and all 14 scripted entry-point scenarios passed after the path correction.

CR round 3 found two runtime argument normalizations that the matcher missed. A nonempty scalar command argument is one argv element, and an aliased search reports its normalized pattern in the result. The corresponding positive and negative regressions passed with all 16 scripted scenarios.

## Code review and verification

CR fixed: bound completion to the runtime's actual operation, including path bytes, resolved skill paths and normalized arguments. The final rerun passed.

CR risk: non-low — runtime evidence determines displayed completion and shares the existing approval and history paths.

CR review round: 4; reviewer: reused.

Implementation commits `b50c450`, `c20fe39`, `0d6d4bb` and `9530ec7`. On the final source, CLI checks and the Electron build passed. TT passed all 201 unit tests across 18 files. ET passed all 16 scripted CLI/Electron tests, including the actual Electron renderer and main-process bridge. The representative scripted package change took four model rounds with progress and three in the baseline. No live-model sampling was required by the story.
