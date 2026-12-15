# Claude Code in Agent CLI

Developers should be able to select their installed Claude Code subscription without an API key or bridge.

- [ ] Flags and workspace defaults select `claude-code`, default to the Sonnet alias and preserve explicit models. Reject unsupported settings and leave existing providers and defaults unchanged.
- [ ] With the linked runtime, the built CLI performs a tool round, preserves approvals and stores the final answer. Missing authentication gives actionable guidance without sending a prompt.
- [ ] Explain setup, limitations and the difference from `anthropic` in help and README.

Provider and credential logic belongs in the sibling runtime. No global configuration edits, account changes, new storage or paid API access. No superseded documents or open design questions. Live verification needs a signed-in Claude Code installation.
