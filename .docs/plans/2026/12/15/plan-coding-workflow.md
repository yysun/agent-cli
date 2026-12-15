# Coding Workflow

> The system ripgrep prerequisite is superseded by [bundle-ripgrep](./plan-bundle-ripgrep.md).

> The source-copy arrangement is superseded by [link-coding-tools](./plan-link-coding-tools.md).

Git base `4e3405146d1c3723452dadc73ddcab56662b9072`

Use the existing runtime 0.11.0 extraTools seam. A local sibling dependency breaks clean installs and publication is outside scope. Copy the reviewed standalone TS module verbatim to core/vendor for this trial, compare bytes across repos before delivery. No public runtime contract or one-way changes. Remove the copy once a proven runtime version exports these tools. Rollback by reverting this story. Shell still has host authority. A preview cannot predict arbitrary command effects.

## Phased Tasks
### 1. Faithful terminal evidence
- [x] Fix cli/src/tool-trace-renderer.ts for the existing shell text envelope and JSON. Test failure and unknown output, preserve compact trace rows.
- [x] In tool-approval-ui.ts and core/agent-runtime.ts separate approval from trace summaries. Show escaped argv and scoped minus/plus changes. Recheck approved file state before execution, including changes earlier in a batch. Cover cancellation and controls.

### 2. Focused coding in either CLI mode
- [x] After the runtime probe and module, wire the same tools beside update_plan, update core/agent-files.ts and diagnostics, test real execution. Update README and indexed wiki pages.
- [x] Run npm run check and npm run test:unit. Run all offline CLI E2Es including coding-workflow against the built binary and compare module bytes.

The existing release workflows run the affected suites on Ubuntu. Ensure the local ripgrep test prerequisite there before the existing test step. No changes to publishing or permissions.
Milestone 1d61459 passed the build and 59 focused tests. End-to-end verification pending.
Milestone cbff3b2 passed build, 25 trace tests and byte comparison against llm-runtime b4e42af. Full suites pending.
