# Coding workflow

> The source-copy arrangement is superseded by [link-coding-tools](./link-coding-tools.md).

## Summary
The CLI can find references, make a focused edit and report command results. Approval prompts show command arguments or the proposed change. File approvals expire when the target changes.

## Verification
AR risk: non-low — approval and workspace mutation boundaries across two consumers
AR review round: 1; reviewer: new
AR passed: no blocking architecture flaws

CR risk: non-low — CLI output compatibility
CR review round: 3; reviewer: reused
CR passed: no major findings

VR risk: non-low — file approvals, command reporting and cross-repository integration
VR review round: 1; reviewer: reused
All 207 offline tests passed, including ten coding workflow cases. Independent probes verified terminal escaping and both repositories’ tool modules match byte for byte. The five scripted scenarios verify execution. Autonomous model quality remains untested.
VR passed: all acceptance criteria complete

## Notes
On macOS with Node 22.23.4, the CLI build, 183 unit tests and 24 offline E2E cases passed. The initial verbose fixture expected no separator. The test now checks the established leading blank line and exact reply. Review also caught raw terminal controls in trace output, now escaped.

The CLI mirrors the opt-in source module from llm-runtime b4e42af. The npm dependency remains 0.11.0. Content search requires ripgrep. No publication or live provider calls.
