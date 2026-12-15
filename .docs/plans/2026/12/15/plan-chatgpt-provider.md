# ChatGPT selection

Base `02e0266e770489e7398fbebe60a0bfc1e586e0e9`. The linked runtime owns Codex access. Keep the CLI limited to selection, configuration, setup guidance and validation. Codex installation and model access are external prerequisites. No one-way change. Roll back the CLI before removing the provider in the runtime.

## Phased Tasks

### 1. Select the linked provider
- [x] Require the sibling story's successful Codex probe and runtime build. Update core/agent-runtime.ts to accept chatgpt without keys, default to gpt-6.3-astra and preserve current model precedence and base URL restrictions.
- [x] Update CLI help, README and tracked bundle. Cover flag and environment selection, key independence and existing defaults in offline tests.

### 2. Verify the CLI
- [x] Run npm run check and the unit suite.
- [x] Run the offline CLI E2E suite and the story's isolated live coding scenario. Use the existing ChatGPT subscription only.

Milestone `74f14cb` built against the linked runtime. All 77 focused CLI tests passed.

Verification on macOS ARM64, Node 22.23.4 and Codex 0.174.0 passed. Check, 186 unit tests, 24 offline E2E cases and a live ChatGPT coding turn. The loopback fixtures required permission to listen locally. The live run used no bridge. One failing rounding test became two passing tests with only price.js edited and the final reply saved.
