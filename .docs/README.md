# Agent CLI docs index

Code is the source of truth for behavior. Dated requirements, plans, completion notes, and story test scenarios are historical records. The [project README](../README.md#what-is-gone) supersedes records for removed features.

| Area | Topics and source paths | Living docs | Status |
| --- | --- | --- | --- |
| CLI | One-shot and interactive modes, chat creation and resume · `cli/src/agent-cli.ts` | [Run](../README.md#run) | current |
| Workspace and configuration | Workspace selection, credentials, runtime defaults and flags · `core/workspace-environment.ts`, `core/agent-config.ts` | [Environment](../README.md#environment), [Runtime settings](../README.md#runtime-settings) | current |
| Prompts and skills | Workspace instructions and skill discovery · `core/agent-files.ts` | [Prompt and skill loading](../.wiki/features/prompt-and-skill-loading.md) | current |
| Chat storage | Workspace layout, current chat, transcripts and traces · `core/paths.ts`, `core/workspace-store.ts`, `core/chat-store.ts` | [Workspace and storage](../README.md#workspace-and-storage), [Chat store](../.wiki/features/chat-store.md) | current |
| Turn execution | Model calls, progress and final replies · `core/agent-runtime.ts`, `core/turn-plan.ts`, `cli/src/turn-executor.ts` | [Chat turn lifecycle](../.wiki/flows/chat-turn-lifecycle.md) | current |
| Terminal prompts | Tool approval and user questions · `cli/src/tool-approval-ui.ts`, `cli/src/human-input-ui.ts` | [Runtime settings](../README.md#runtime-settings) | current |
| Build and tests | CLI bundle, unit and end-to-end coverage · `package.json`, `tests/` | [Build layout](../.wiki/concepts/build-layout.md), [Validation](../README.md#validation) | current |
