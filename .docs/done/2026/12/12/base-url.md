# Override the provider URL for one CLI invocation

## Summary

`--base-url <url>` and `--base-url=<url>` override the configured API root for
`openai-compatible` and `ollama`. The override lasts for the invocation, including
interactive turns. Other providers reject the flag before creating a chat.

## Verification

- `npm run check` passed. All 172 unit tests and 14 scripted end-to-end tests passed.
- The [routing test](../../../../../tests/e2e/base-url.e2e.test.js) exercised both
  providers through the built CLI. The local server received requests at both
  override paths and then at the original path when the flag was omitted.
  The workspace `.env` stayed unchanged.
- Unit tests covered missing and invalid values, unsupported providers, escaped
  message text, and the API key requirement. No live provider was called.

### Final VR result

No formal VR was run. Verification used the implementation checks above.

## Notes

Use a trusted [API root](../../../../../README.md#custom-api-endpoints).
The client appends `/chat/completions`. The `openai-compatible` provider sends
`OPENAI_COMPATIBLE_API_KEY` to the chosen endpoint.
