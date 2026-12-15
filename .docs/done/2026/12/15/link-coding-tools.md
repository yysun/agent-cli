# Link coding tools

## Summary
Agent CLI now declares `../llm-runtime` in its manifest and lockfile. The CLI bundle imports both execution and preview helpers. The duplicate source is gone.

## Verification
AR risk: non-low — temporary sibling dependency and release sequencing
AR review round: 2; reviewer: reused
AR passed: no blocking architecture flaws

CR risk: non-low — linked dependency and package exports
CR review round: 1; reviewer: reused
CR passed: no major findings

VR risk: non-low — local dependency and package exports
VR review round: 1; reviewer: reused
Both repos passed verification. The linked runtime supplies execution and preview helpers. Clean installation restored the link, the package includes typed exports, and 310 runtime tests, the runtime E2E and 207 CLI tests passed. Release order is documented.
VR passed: all acceptance criteria complete

## Notes
Verified locally with Node 22.23.4 and npm 10.9.9. Build the sibling runtime first. Publish the runtime and pin that release in the CLI before publishing the CLI.
