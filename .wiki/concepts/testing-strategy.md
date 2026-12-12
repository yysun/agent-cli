---
title: "Testing Strategy"
type: "concept"
status: "active"
language: "default"
source_paths:
  - "package.json"
  - "tests/unit/agent-cli.test.js"
  - "tests/unit/agent-config.test.js"
  - "tests/unit/agent-files.test.js"
  - "tests/unit/paths.test.js"
  - "tests/unit/agent-runtime.test.js"
  - "tests/unit/chat-store.test.js"
  - "tests/e2e/agent-cli.e2e.test.js"
  - "tests/e2e/live-turn-progress.e2e.test.js"
  - "tests/e2e/plain-final-reply.e2e.test.js"
updated_at: "2026-12-12"
---

# Testing Strategy

The repo checks the kept product surfaces: CLI, core runtime/config/storage, skill loading, workspace paths, and the local live-provider E2E path.

## Default Validation Path

`npm test` runs:

1. `npm run check`
2. `npm run test:unit`
3. `npm run test:e2e`

`npm run check` itself rebuilds the CLI bundle and syntax-checks the shipped CLI plus selected test/config files.

## Unit Test Focus

- `agent-cli.test.js` checks argument parsing, `.env` loading, workspace selection, startup diagnostics, interactive mode, and output behavior.
- `agent-config.test.js` checks runtime normalization and environment-backed defaults.
- `agent-files.test.js` checks `AGENTS.md`, workspace skills, opt-in global skills, and skill inventory messages.
- `paths.test.js` checks workspace root and path constants.
- `chat-store.test.js` checks `.agent-cli/chats` persistence, current chat selection, stream trace files, and the rule that `.agent-cli` is created under the resolved workspace.
- `agent-runtime.test.js` checks provider validation, `llm-runtime` handoff, tool-call handling, and cleanup.

## E2E Coverage

`base-url.e2e.test.js` verifies routing for both custom endpoint providers and checks that the next invocation uses the workspace default.

`live-turn-progress.e2e.test.js` and `plain-final-reply.e2e.test.js` run the built CLI against a local scripted provider. They check stderr progress, stdout replies, and persisted history without live model calls.

`workspace-storage.e2e.test.js` checks that a fresh workspace ignores older data, loads current skills, and resumes a saved chat using the local fixture.

`agent-cli.e2e.test.js` uses a live provider and requires `GOOGLE_API_KEY`.

## Removed Coverage

Relay, web, `agent-world-cli`, world runtime, and remote-host tests were deleted with those surfaces. Stale wiki pages describe the old behavior but should not be used as current test guidance.
