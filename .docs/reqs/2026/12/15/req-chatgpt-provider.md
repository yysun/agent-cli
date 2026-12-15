# ChatGPT in Agent CLI

Running a coding task with a ChatGPT subscription currently needs an external HTTP bridge and a placeholder key.

- [x] A user with Codex signed in to ChatGPT can select `chatgpt` through flags or workspace defaults. The CLI supplies the benchmark model when omitted, honors explicit models and rejects a custom base URL. Existing defaults stay intact.
- [x] The linked runtime performs model access. Agent CLI keeps its existing permissions, tool execution and transcript behavior, without a second provider implementation.
- [x] The built CLI completes a real coding turn through the subscription with no bridge or API key. Help and README explain setup, failure recovery and limits.

Keep `../llm-runtime` linked. No credential import, new persistent formats, automatic login, global setup changes or provider switch for existing users. No blocking questions or superseded documents. Update README.
