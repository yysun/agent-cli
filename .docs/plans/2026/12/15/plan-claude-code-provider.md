# Select Claude Code

Base `35fd2e8f12ac79fe5618eedb3a05a5c0fb61fe85`. Use the linked runtime provider. Keep current runtime settings precedence, storage and approval gates. No one-way change. Revert the CLI before the runtime.

## Phased Tasks

### 1. Select the local provider
- [x] After the runtime probe and build, add selection and default model to core/agent-runtime.ts. Add help and README setup instructions. Regenerate the tracked bundle.
- [x] Cover selection, option precedence, incompatible options and built CLI behavior using isolated fixtures.

### 2. Verify the consumer
- [x] Run npm run check and the unit suite.
- [x] Run offline E2E tests and the story spec. Record the real login state and any remaining live verification gap.

Milestone `8ff8d56` built with the sibling package linked. All 34 agent-runtime tests passed.

Help correction `951d244` verified with the rebuilt CLI.

Check, build, 187 unit tests and 25 offline E2E tests passed on macOS ARM64. The scripted Claude Code round read a file, stored the answer and refused a noninteractive write. The real signed-out CLI chose sonnet, exited 1 with no stdout and instructed the user to sign in. Live subscription inference remains unverified until sign-in.
