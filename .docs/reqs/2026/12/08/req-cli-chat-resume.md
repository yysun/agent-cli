# Resume a saved chat from the CLI

A script can send another message to the current chat, but it cannot name an older chat without entering the interactive shell. It needs a one-shot command that targets a saved chat in the selected workspace.

## Acceptance criteria

- [x] `agent-cli --chat-id <chat-id> <message>` sends one follow-up using the named chat's saved history. The normal turn flow appends the result there and makes that chat current when it persists the turn.
- [x] `--workspace` selects the workspace where the ID is resolved. Other existing CLI options still apply.
- [x] Missing IDs, missing messages, invalid or unknown IDs, and conflicts with `--new-chat` fail clearly without sending a turn, creating a chat, or switching the current chat.
- [x] Help and the README show the command and the README explains how to find the ID. Existing one-shot and interactive entry points still work.

## Scope

Reuse local chat storage, runtime settings, and the existing turn lifecycle. The flag is for one-shot follow-ups and requires a message. No subcommand, Codex session import, storage changes, or new chat listing command.

No earlier story record is superseded. Update the README's Run section.
