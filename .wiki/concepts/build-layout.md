---
title: "Build Layout"
type: "concept"
status: "active"
language: "default"
source_paths:
  - "README.md"
  - "package.json"
  - "tsconfig.core.json"
  - "tsconfig.cli.json"
updated_at: "2026-12-12"
---

# Build Layout

This page answers a simple question: which files do developers edit, and which files do users actually run?

## Source Trees

- `cli/src` is the command-line source.
- `core` is shared TypeScript source for runtime, config, prompts, storage, and workspace setup.
- `tests` contains unit, scripted and live-provider E2E coverage.

The old `server/`, `web/`, and `agent-world-cli` surfaces are deleted.

## Shipped Outputs

- `bin/agent-cli.js` is the generated CLI executable.

`core` remains TypeScript source checked with no emit. Generated runtime files beside `core/*.ts` are not the source of truth.

## Main Commands

- Build the sibling `../llm-runtime` checkout first. The CLI's local dependency links to it on `npm ci`. Rebuild the runtime after editing its TypeScript. See [Build from source](../../README.md#build-from-source).
- [Publish the runtime first](../../README.md#publish-to-npm), then pin that version in the CLI before tagging it.
- `npm run build` checks core and builds the CLI bundle.
- `npm run check` builds and runs `node --check` against key JS/test files.
- `npm run test:unit` builds and runs Vitest unit tests.
- `npm run test:e2e` builds and runs scripted and live-provider CLI tests. See [[testing-strategy]].

For runtime behavior, see [[cli-entry-and-host-modes]].
