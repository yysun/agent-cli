# Live reports for multi-step turns

Story base `e15d34f6c8d84e525f297b59dfb58f384434b5f9`.

Use one turn-local `update_plan` metadata tool in the existing runtime, with an ordered checklist and a single active step. Model proposals create, advance or revise work. Each step declares its outcome category (workspace read, change, or command verification), and the host admits an advance only after observing a matching successful tool result with no failed or unverified substantive attempts in the step. Keep completed work on revision and retire replaced work with a short reason. Use the next completed-model boundary to read settled preflight failure artifacts for the previous batch in both completion modes, avoiding guesses from truncated responses. Reject mixed plan/work plus `ask_user_input` batches before they can reach host input handling. Use the existing host lifecycle to settle failure, cancellation and clarification. Status is derived in memory from accepted proposals and observed execution. Plan events and metadata tool messages are omitted from durable history.

Apply approval exemption only to the host-owned metadata tool. Real actions keep the complete existing approval batch semantics. A batched plan executes before the following substantive tool once the runtime approves the batch. If the initial batch is denied, no checklist or work from that batch runs. An existing checklist settles on later denial. Existing tool execution and validation remain responsible for the work. A final plan advance may require one extra model round because terminal handoffs must stand alone. Add next-step guidance to the common final-answer prompt; keep it in the existing user-facing reply.

No schema, dependency or user configuration changes. The main risks are classifying a failed command as successful, a tool error bypassing result observation, filtering out real assistant tool calls from mixed history, and making users approve a progress update. Cover all four with deterministic fixtures. Use the installed runtime with a scripted loopback provider to verify integration without a separately billed model. The scripted fixture establishes execution order and budgets; prompt adherence across live models remains an open measurement.

## Phased Tasks

### 1. Confirm the integration and build shared progress

- [x] Probe installed 0.10.0 with the production adapter seam. Confirm serial metadata/action execution in a batch, pre-execution batch approval, rejection without side effects, tool result shapes, and metadata tool choice under read-only permission. Stop and revisit the design if existing runtime hooks cannot preserve these behaviors.
- [x] Implement ordered, bounded plan proposals and receipt-driven advancement in `core`, with shared adapter hooks for streaming and non-streaming turns. Cover malformed batches, result failures, lifecycle settlement and durable-history filtering.
- [x] Update built-in guidance for useful plans, evidence, short explanations and a conditional final next step.

### 2. Show progress in both clients

- [x] Render plan changes through CLI stderr outside tool diagnostics and preserve stdout. Render one accessible updating Electron checklist independent of verbose mode; preserve its terminal state through transcript recovery after cancellation or failure, and clear it on a new turn or chat switch.
- [x] Document behavior in `README.md`, and rebuild the tracked CLI entry point.
- [ ] Verify the outcomes in `.docs/tests/test-live-turn-progress.md` through the built CLI and Electron, and run the existing unit suite.

## Architecture review and first probe

AR fixed: the revised plan covers Electron recovery, mixed clarification, settled preflight evidence and mixed-message history. Rerun result passed.

AR risk: non-low — coordinates runtime evidence, approvals, cancellation and saved history.

AR review round: 2; reviewer: reused.

Installed-runtime loopback probe passed. Ask approval preceded metadata and file work, denial executed neither, and read mode executed the metadata while rejecting the write. The probe used the actual streaming and complete entry points with synthetic responses.
