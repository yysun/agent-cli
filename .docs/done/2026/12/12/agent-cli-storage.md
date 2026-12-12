# Agent CLI owns its workspace storage

## Summary

Agent CLI now saves chats in `.agent-cli/chats` and discovers workspace skills in
`.agent-cli/skills`. Opt-in personal skills come from `~/.agent-cli/skills` and
`~/.agents/skills`. Startup no longer reads `world.json` or prints workflow and
agent lists. The Agent World configuration exports and storage aliases were removed.

## Verification

- `npm run check` passed. All 169 unit tests and 13 scripted end-to-end tests passed.
  No live provider was used.
- The [storage regression test](../../../../../tests/e2e/workspace-storage.e2e.test.js)
  first reproduced the old CLI loading legacy skills and reporting malformed metadata.
  The rebuilt CLI ignored both, left the old chat pointer unchanged, and resumed its
  own chat with the previous reply intact.
- An isolated manual copy test verified `/chats`, `/use`, current chat selection,
  and discovery of copied workspace and personal skills.
- A source and bundle scan found no Agent World references in the CLI, core, generated
  executable, or package manifests.

### Final VR result

No formal VR was run. The implementation was verified directly against the requested
fresh start and manual copy behavior.

## Notes

Existing `.agent-world` data stays in place. Users who need earlier chats or skills
can [copy selected folders](../../../../../README.md#copying-existing-chats-and-skills).
Both storage directories remain ignored by Git to keep transcripts private.
