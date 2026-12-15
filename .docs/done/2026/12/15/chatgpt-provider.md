# ChatGPT subscription provider

## Summary

Added provider selection and setup guidance in `74f14cb`. Agent CLI uses the linked runtime and defaults to `gpt-6.3-astra` when the user selects ChatGPT without a model.

## Verification

AR passed: no blocking architecture flaws

AR risk: non-low — subscription authentication, subprocess isolation, public provider types and two linked repositories.

AR review round: 1; reviewer: new

CR fixed: removed automatic ChatGPT registration and added coverage for default and explicit provider lists; rerun result passed

CR risk: non-low — provider defaults, authentication and cross-repository dispatch.

CR review round: 2; reviewer: reused

VR passed: all acceptance criteria complete

VR risk: non-low — subscription authentication, subprocess isolation, public provider selection and linked CLI execution.

VR review round: 1; reviewer: reused

**llm-runtime**

1. Complete. `generate`, `complete` and `streamComplete` accept explicit ChatGPT selection without keys or a bridge. `065f0de` preserves the default Ollama roster.
2. Complete. Provider tests cover buffered text and tool events, call IDs, result replay and approval cancellation. The live CLI transcript confirms tool execution and the saved final answer.
3. Complete. Offline tests cover missing Codex, wrong login, cancellation, failed and malformed turns, native activity, cleanup and successful transport recovery.
4. Complete. Built `generate` returned `SUBSCRIPTION_OK`, `natural_stop` and 18,906 input / 21 output tokens. README, changelog and wiki document setup and constraints.

**agent-cli**

1. Complete. Tests cover flags, workspace settings, model precedence, unsupported options and unchanged defaults. Live diagnostics confirmed `chatgpt` and `gpt-6.3-astra`.
2. Complete. The linked runtime owns model access. The transcript records read, search, edit and test calls, matching results and the final answer under `.agent-cli/chats`.
3. Complete. The key-free built CLI repaired only `price.js`. One baseline failure became two passing tests with unchanged tests. Help and README cover sign-in, recovery and limits.

All plan tasks complete. Both checks and builds passed, along with 329 runtime tests, 186 CLI unit tests and 24 offline CLI E2E tests. The separate Gemini live suite was outside scope. CR passed on rerun.

## Notes

Verified on macOS ARM64 with Node 22.23.4 and Codex CLI 0.174.0. Each turn launches a separate process and buffers the response. Subscription limits apply. Build the sibling runtime first. Remove incompatible temperature and token settings when switching from the example environment.
