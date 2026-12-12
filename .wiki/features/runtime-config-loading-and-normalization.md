---
title: "Runtime Config Loading And Normalization"
type: "feature"
status: "active"
language: "default"
source_paths:
  - "README.md"
  - ".env.example"
  - "core/agent-config.ts"
  - "core/workspace-environment.ts"
updated_at: "2026-12-12"
---

# Runtime Config Loading And Normalization

`core/agent-config.ts` turns raw runtime settings into one clean object the CLI can pass to the model runtime.

## What It Loads

Runtime defaults come from `AGENT_CLI_*` environment variables, usually populated from the selected workspace’s `.env` by `core/workspace-environment.ts`. CLI flags and programmatic options can override those defaults.

There is no current `runtime.json`, selected-agent metadata, or selected-agent runtime override file.

## What It Normalizes

- provider, model and the optional `--base-url` API root
- temperature and max token limits
- tool permission and reasoning effort
- web search settings
- past message count
- stream and stream-trace flags

It still accepts older aliases such as `modal`, `tokens`, `permissions`, and `reasoning`, then rewrites them into the current names.

## What It Does Not Do

It does not load provider secrets directly and does not choose the workspace. Credentials are environment values validated later by [[model-runner-handoff]]. Workspace selection is [[workspace-root-resolution]].

## Validation Style

Bad values fail early: invalid numbers, unsupported enum values, and malformed booleans throw clear config errors before a model turn starts.
