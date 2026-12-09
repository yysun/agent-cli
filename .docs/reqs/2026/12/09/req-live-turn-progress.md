# Live plans and explanations

> Superseded in part by [req-plain-final-reply](req-plain-final-reply.md): any plain reply without tool calls now ends a turn, the checklist is model-maintained and display only (no evidence matching, no continuation retry, no unfinished notice), and no control tools are offered.

During a multi-step workspace task, users see a busy indicator or tool diagnostics and have to infer what the agent is doing and what remains. Give them one short checklist that follows the work, a plain-language explanation when the approach changes or a step cannot finish, and a practical next step in the answer when they can use one.

## Acceptance criteria

- [x] On a supported multi-step workspace task, the agent proposes two to five steps before the substantive work starts and updates the same checklist as work proceeds. A direct answer and a simple one-action request stay direct. Planning adds no user approval prompt and preserves existing permission modes.
- [x] A step can finish only after matching runtime results from its own execution. A file write, a successful verification command, and a failed verification command have distinct outcomes. Failed or cancelled work cannot silently become complete. Clarification shows that the agent is waiting and resumes under the existing turn rules.
- [x] A material revision carries a concise user-facing reason. Blocked or stopped work is explained without replaying tool payloads or model reasoning. The final answer identifies material verification limits and ends with one concrete suggested next step when useful, while preserving explicitly requested exact output and format.
- [x] Electron shows a single updating checklist with status text even when verbose mode is off. Terminal progress goes to stderr, and stdout retains its answer contract. Plans are scoped to the current turn and are absent from saved messages, trace records, and future turns.
- [x] A representative repository update groups plan changes with the next substantive tool call when possible and needs at most one additional model round. Direct answers add zero rounds. Verify through the normal CLI and Electron entry points with isolated fixtures.

## Scope

Use the existing completion loop and tool approvals. Initial evidence adapters cover built-in workspace reads, file/directory changes, and command verification. A progress checkmark records a confirmed tool outcome. It cannot establish broader task correctness on its own. Persistent task queues, a new approval mode, and automatic execution of suggested next steps are outside this release.
