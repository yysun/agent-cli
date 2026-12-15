# Bundle ripgrep

## Summary
The CLI uses the linked runtime’s platform binary. Coding fixtures now run with an empty PATH and release tests need no system installation.

## Verification
AR risk: non-low — platform-specific executable dependency and read-only search
AR review round: 1; reviewer: reused
AR passed: no blocking architecture flaws

CR risk: non-low — platform binaries and read-only execution
CR review round: 1; reviewer: reused
CR passed: no major findings

VR risk: non-low — native dependencies and cross-platform installation
VR review round: 1; reviewer: reused
Both repositories passed verification. All 312 runtime tests, the coding E2E and 207 CLI tests passed. Search worked without PATH or install scripts. Omitting the binary produced recovery guidance and left editing functional. All 12 targets are locked. Execution was verified on macOS ARM64 only.
VR passed: all acceptance criteria complete

## Notes
The packed runtime was installed offline in an isolated npm consumer. Windows x64 and ARM64 packages contain bin/rg.exe. The local sibling dependency and release order remain unchanged.
