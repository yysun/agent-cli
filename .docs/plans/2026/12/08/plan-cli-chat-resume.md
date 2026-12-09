# Deliver CLI chat resume

Git base: `629d515b3cb0ce842f262b8338ed099f4706f341`

The user chose a `--chat-id` flag on the existing one-shot command. Load the requested chat through the existing exact-ID loader so invalid or missing IDs fail directly. Let the normal turn write set the current chat. There is no migration or format change.

## Phased Tasks

### 1. Send a follow-up to a named chat

- [x] Parse and validate `--chat-id` in `cli/src/agent-cli.ts`, keep the existing option parser, and select the named chat for the normal one-shot turn.
- [x] Document the command in CLI help and the README and rebuild the checked-in CLI executable.
- [x] Cover targeting a non-current chat, selected-workspace routing, and rejected invocations in the CLI entrypoint tests.
- [x] Run `npm run check` and `npm run test:unit`.
- [x] Run the executable scenarios in [the E2E spec](../../../../tests/test-cli-chat-resume.md) with an isolated workspace and a deterministic provider response.

## Architecture review

AR passed: no blocking architecture flaws

AR risk: low — one additive CLI flag backed by the existing chat loader and turn persistence.

AR review round: 2; reviewer: not applicable

## Implementation milestone

`b02b11a` implements the flag, docs, bundle, and focused regression coverage. The 43 CLI entrypoint tests passed before the commit.

CR passed: no major findings

CR risk: low — the new flag resolves an existing local chat before handing off to the established one-shot turn.

CR review round: 1; reviewer: not applicable
