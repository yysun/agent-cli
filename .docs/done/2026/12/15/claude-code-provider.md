# Local Claude Code subscription

## Summary

Added Claude Code selection and a built CLI test in `8ff8d56`. `951d244` clarified unsupported flags in the command help.

## Verification

AR passed: no blocking architecture flaws

AR risk: non-low — subscription authentication and billing boundaries, shared subprocess handling and public provider selection across two repositories.

AR review round: 1; reviewer: new

CR fixed: included cache reads and writes in Claude Code usage, documented verification limits, and updated CLI help and bundle; rerun result passed

CR risk: non-low — authentication, shared process handling and public usage reporting.

CR review round: 2; reviewer: reused

VR passed: all acceptance criteria complete

VR risk: non-low — subscription authentication, shared subprocess handling and public provider behavior across two repositories.

VR review round: 1; reviewer: reused

**llm-runtime**

1. Complete. The installed Claude Code 2.1.346 rejected the signed-out request with login guidance. Fixtures confirmed rejection of API-backed, third-party and ambiguous sessions before passing conversation data.
2. Complete. Fixtures covered structured generation, completion, buffered delivery, tool replay, cached token accounting, malformed results, cancellation and cleanup. The host retains execution and approvals.
3. Complete. Default registration, Codex and Anthropic regression tests passed. README, changelog and wiki cover setup, data exposure, limits and verification scope.

**agent-cli**

1. Complete. Tests cover workspace selection, explicit flags, Sonnet default, model overrides, incompatible settings and unchanged API-provider configuration.
2. Complete. The built CLI with a scripted provider read a file, stored the reply and denied a noninteractive write without modifying the file. The installed signed-out CLI exited 1 with empty stdout and login guidance.
3. Complete. README, help and generated bundle distinguish subscription authentication from `anthropic` API access and explain unsupported options.

All plan tasks completed. Both checks and builds passed, along with 350 runtime tests, 187 CLI unit tests and 25 offline CLI E2E tests. CR passed on rerun.

**Verification limit** — Signed-in inference remains unverified. The installed CLI was signed out, so the plans’ conditional live success scenarios could not run. Successful replies and tool rounds used scripted fixtures.

## Notes

Local verification used macOS ARM64, Node 22.23.4 and Claude Code 2.1.346. After signing in with `claude auth login --claudeai`, run the [subscription scenario](../../../../tests/test-claude-code-provider.md) to verify account-specific behavior. No API credentials were used.
