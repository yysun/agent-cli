# Coding Workflow

> The source-copy arrangement is superseded by [link-coding-tools](./req-link-coding-tools.md).

A developer approving a bug fix sees a filename or an elided script. In the built CLI a test exiting 1 and its passing rerun both printed a checkmark. Make each decision and result inspectable.

- [x] Verbose shell diagnostics distinguish success, failure, abort, timeout, truncation and unknown results for both text and JSON without changing model messages or final stdout.
- [x] In ask mode show the exact program, arguments (including inline scripts) and directory, or a reviewable file change for edit_file and write_file, before approval. Escape terminal controls. Refuse unsafe or oversized previews and stale approvals. Keep batch denial, noninteractive cancellation and read-only behavior.
- [x] Both terminal and one-shot runs offer search_content and edit_file with the runtime story semantics. Preserve plans, clarification and final replies. Encourage finding the target, focused edits and rerunning relevant checks.
- [x] Verify the five coding scenarios offline with real files and commands. Report tool execution separately from autonomous model quality.

Keep the published runtime pin, storage and CLI flags. No auto-approval change, sandbox, new agent, long-term history policy or live model. README, lifecycle and prompt wiki change. No superseded story or blocking question.
