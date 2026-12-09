# CLI chat resume

## Summary

Use `agent-cli --chat-id "$CHAT_ID" "Follow-up message"` to run one turn in a saved chat. The normal turn write makes that chat current.

## Verification

`npm run check` and all 201 unit tests passed. Both executable scenarios passed with a stubbed provider response on the installed `llm-runtime` 0.10.0 and the pinned 0.7.0 built from the local release tag in an isolated checkout.

VR passed: all acceptance criteria complete

- The built CLI sent the non-current chat's history and the follow-up, printed the reply, and saved both messages there. The other transcript was byte-for-byte identical, and `current.json` pointed to the resumed chat.
- Running from another directory with `--workspace` selected the requested workspace. The provider request used the explicit `--model` override.
- Missing arguments, unknown or invalid IDs, and a `--new-chat` conflict exited with status 1 and relevant diagnostics. The request log, current chat, and transcripts were unchanged.
- Built CLI help lists the flag. The README documents `/chats` and the one-shot invocation. The unit suite covered existing one-shot and interactive entry points.

VR risk: low — the feature delegates chat loading and turn persistence to existing code.

VR review round: 1; reviewer: not applicable

## Notes

The executable checks used deterministic provider responses. The separate dependency upgrade in the working tree was excluded from this delivery.
