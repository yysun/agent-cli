# ChatGPT selection

Base `02e0266e770489e7398fbebe60a0bfc1e586e0e9`. The linked runtime owns Codex access. Keep the CLI limited to selection, configuration, setup guidance and validation. Codex installation and model access are external prerequisites. No one-way change. Roll back the CLI before removing the provider in the runtime.

## Phased Tasks

### 1. Select the linked provider
- [x] Require the sibling story's successful Codex probe and runtime build. Update core/agent-runtime.ts to accept chatgpt without keys, default to gpt-6.3-astra and preserve current model precedence and base URL restrictions.
- [x] Update CLI help, README and tracked bundle. Cover flag and environment selection, key independence and existing defaults in offline tests.

### 2. Verify the CLI
- [ ] Run npm run check and the unit suite.
- [ ] Run the offline CLI E2E suite and the story's isolated live coding scenario. Use the existing ChatGPT subscription only.
