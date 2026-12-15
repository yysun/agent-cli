# Budget coding context

Large reads, logs and long chats accumulate across model calls. The CLI should keep useful recent context within a predictable message budget with no summarization requests.

- [ ] Apply a documented estimated input budget by default on every iteration in both modes. Allow smaller local model windows and larger hosted ones. Keep output limits independent and respect the prior-message cap.
- [ ] Under pressure compact verbose tool results and omit older history as necessary. Preserve system instructions, the latest user request, active human answers and the latest tool batch, including pairing and order. Clearly signal loss and fail before model dispatch if required content cannot fit.
- [ ] Keep original history, approval and execution evidence intact, including after resume. Verify on oversized and long synthetic conversations, measure reduction and check normal small turns.

No model calls for summaries, persistent schema changes, repository index or provider-specific logic. The existing history count becomes an upper bound on eligible messages. No superseded story records or open questions. Update README, CLI help and the chat lifecycle wiki.
