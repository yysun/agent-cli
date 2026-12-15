# Bundle ripgrep

Git base `4febad67835b3a376cdc58becded8177bc55615e`

Use runtime-owned platform packages. Optional dependencies can be omitted, so keep unrelated commands available. No data or public tool changes. Revert the dependency and resolver together for rollback.
## Phased Tasks
### 1. Content search after npm install
- [x] After the runtime install, refresh local dependency metadata, remove system ripgrep setup from CI and correct README.
- [x] Run a built CLI search with an empty PATH in the coding workflow and run the full offline suite.
Milestone 71e7541 refreshed the sibling dependency lock entry. Full CLI suite pending.
