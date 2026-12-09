# E2E spec for resuming a saved CLI chat

Exercise the built CLI as a subprocess in temporary workspaces. Stub the provider response so the scenarios can verify the sent history and persisted output without a live model.

## Follow up in a non-current chat

1. Create chats A and B in a workspace. Verify B is current.
2. From another directory, run `agent-cli --workspace <workspace> --chat-id <A-id> "Follow-up message"`.
3. Verify the provider receives A's history and the new message. Verify the CLI prints the answer, A contains the follow-up and answer, B's transcript is byte-for-byte identical, and A is now current.

## Reject a bad resume

1. With an existing current chat, run `agent-cli --chat-id` without an ID, then with an ID and no message.
2. Run it with an unknown ID, an ID outside the chat root, and with `--new-chat` plus a valid ID and message.
3. Verify each exits nonzero with a relevant error, makes no provider request, and leaves the chat directory list and current chat unchanged.
4. Verify `agent-cli --help` exits successfully and includes the flag.
