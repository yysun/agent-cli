# Link coding tools

Git base `71e479f76aedd6d046c1297507068f46c502cc9d`

The developer explicitly chose ../llm-runtime in agent-cli/package.json. Record that directory dependency and its lockfile link. Use a dedicated ESM subpath. No global link, migration or one-way change. Local installs require the built sibling. Before publishing the CLI, release the runtime and replace the local path with its registry version. Revert the consumer first for rollback.

## Phased Tasks

### 1. One working implementation
- [x] Change package.json and regenerate package-lock.json. Verify npm ci recreates the link and resolve all three imports from the built sibling before removing the copy. Switch core imports, rebuild bin and update the build and lifecycle docs.
- [x] Inspect the output for external imports and run the full offline suite including coding and approval scenarios.
Milestone fea36aa passed a clean offline install, symlink and entry-point checks, and CLI build.
