# Select Claude Code

Base `35fd2e8f12ac79fe5618eedb3a05a5c0fb61fe85`. Use the linked runtime provider. Keep current runtime settings precedence, storage and approval gates. No one-way change. Revert the CLI before the runtime.

## Phased Tasks

### 1. Select the local provider
- [x] After the runtime probe and build, add selection and default model to core/agent-runtime.ts. Add help and README setup instructions. Regenerate the tracked bundle.
- [x] Cover selection, option precedence, incompatible options and built CLI behavior using isolated fixtures.

### 2. Verify the consumer
- [ ] Run npm run check and the unit suite.
- [ ] Run offline E2E tests and the story spec. Record the real login state and any remaining live verification gap.
