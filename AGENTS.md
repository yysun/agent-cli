# Agent CLI

Rules for AI agents working in this repo:

- Workspace root: use `--workspace <path>` when provided, otherwise use `cwd`. Resolve `AGENTS.md`, workspace `.agent-cli/skills`, `.agent-cli`, and `.env` from that root. When `AGENT_CLI_GLOBAL_SKILLS=true`, also load `~/.agent-cli/skills` and `~/.agents/skills`. Workspace skills take precedence.
- Storage: use `.agent-cli` only. Leave older data untouched. No fallback reads, automatic imports, or startup metadata files.
- Layout: chats in `.agent-cli/chats`; workspace skills in `.agent-cli/skills`.
- Runtime precedence: CLI flags > `.env` `AGENT_CLI_*` runtime defaults.
- `.env`: credentials and `AGENT_CLI_*` runtime defaults only. It does not select the workspace.
- Build outputs: CLI -> `bin/agent-cli.js`; core remains TypeScript source and is checked with no emit.
- Source of truth: prefer editing `cli/src` and `core`. Avoid editing generated outputs unless required.
- Imports: keep local ESM imports using `.js` extensions.
- Deleted surfaces: no desktop app, relay server, web app, `agent-cli --remote`, or persisted agents.
- Historical plans and test scenarios in `.docs/` for deleted surfaces are superseded by the current [README](README.md).
- Safety: keep execution local-first. Do not move workspace files, tools, provider keys, or long-term memory off-machine.
- Validation: prefer targeted checks. Key commands: `npm run build`, `npm run check`, `npm run test:unit`, `npm run test:e2e`.
- E2E live LLM: when a real model is needed in `test:e2e`, use provider `google` with model `gemini-2.5-flash` (requires `GOOGLE_API_KEY`).
- Editing: prefer root-cause fixes, keep changes minimal, update tests/docs when behavior changes, and do not describe outdated layouts as current.
