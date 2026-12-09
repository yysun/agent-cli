# Plan: plain final reply

Story bases: agent-cli `9f47813`, llm-runtime `f3dcd7b` (both clean at start).

Baseline before changes: llm-runtime `npm test` 293/293; agent-cli `test:unit` 201/201; agent-cli
`test:e2e` (only `tests/e2e/agent-cli.e2e.test.js`) has 4 live Google scenarios failing with HTTP
402 (prepaid credits depleted, outside this story). The scripted `live-turn-progress` file (CLI and
Electron) is not in a script; it is run directly. `test:e2e:electron` is a live Gemini test and
cannot run while the key is depleted, so Electron's `ask_user_input` flow is covered by the default
`humanInputAvailable = true` (unit test: no `builtIns` passed) rather than live.

## Decisions

- **New value for the existing runtime option.** `LLMRuntimeCompleteOptions.defaultTextResponseMode`
  gains `'final_text'`: a non-truncated plain text reply ends the run as its final answer. The
  facade (`runtime.ts` `runRuntimeCompletion`, shared by `complete()` and `streamComplete()`) maps it
  to the loop's `'permissive'` and, in its `classifyTextResponse`, returns `verified_final_response`
  after the `stopKind: 'length'` check and after an explicit mutation `completionGate` (which keeps
  priority), before the existing evidence checks. `onTextResponse` already appends the assistant
  message once and sets `output`.
  Why not redefine `'permissive'`: rlpCRM (`api/src/runtime/runChatCompletion.ts:377`, registry
  0.10.0) and rlp_mobile_chat (`^0.6.6`) already pass it; rlpCRM takes its answer from `answer_delta` or the completed `output`, so a new
  meaning would make it show unrequested narration as the answer after an upgrade. Why not
  `rejectedTextRetryLimit: 0`: it ends as `status: 'failed'` with an error string that agent-cli
  must parse, and skips the plan check. The new value is an additive API change, not a user flag.
- **agent-cli passes `defaultTextResponseMode: 'final_text'`** in `runChatTurn`. The existing
  `handleCompletedOutput` → `resolvePlainCompletion` plan check runs on both stream and non-stream
  paths, so unfinished plan steps still continue the turn. No plan code change.
- **Prompt:** replace agent-cli's two final-reply lines with: give the final reply as plain text,
  shown exactly as written; use `final_answer` only to report partial results when the work cannot
  continue. Keep the plan and next-step lines. The runtime's injected loop contract still says
  "prefer `final_answer`"; leave it unless live turns show it matters (threshold below).
- **History:** no trimmed compare. Providers set `assistantMessage.content` equal to the text, so the
  existing exact compare keeps one copy; the measured duplicates came from the rejected draft and the
  `final_answer` copy, both gone on the new path. Tests assert one saved reply.
- **No `ask_user_input` without input (user decision: the question comes back as reply text).**
  `runChatTurn` gains `humanInputAvailable` (default `true`). When `false` it passes a complete
  `builtIns` map: every built-in `true` except `ask_user_input: false`, typed
  `satisfies Record<BuiltInToolName, boolean>` so a new runtime built-in breaks the type check
  instead of being silently dropped (object selections are allowlists in `builtins.ts:328-355`).
  The CLI turn executor passes `Boolean(inputPrompt)`. Electron and interactive sessions keep it.
- **Streaming display:** `text_delta` stays ignored; an accepted plain reply prints once when the
  `completed` event arrives (existing code path). Documented, not changed here.
- **Dependency rollout:** agent-cli resolves `node_modules/llm-runtime -> ../../llm-runtime` and
  imports its built `dist/`; rebuild llm-runtime before agent-cli. A registry install of 0.10.0
  would lack `'final_text'` and fail the type check; the scripted e2e "one request per plain reply"
  catches a behavioural revert. Version bump and publication stay with the user.

## Risks

- A coding turn that narrates ("Let me check the file…") without a plan now ends there; the plan
  rule covers multi-step workspace work only. Watched by the live ending-kind record and existing
  e2e scenarios.
- Models may keep calling `final_answer` because of the runtime's loop contract. Threshold: more
  than 1 in 10 live turns per model ending through `final_answer` → make that contract line follow
  `'final_text'` in llm-runtime (return to AR).
- The rejected-text fallback in agent-cli becomes nearly unreachable; leave it (later removal-only
  release), do not extend it.

## Phased Tasks

### 1. Probe (bounded, first)

- [x] With the llm-runtime facade change built and the scripted loopback provider: a plain reply
      with `'final_text'` completes in one request via `complete()` and `streamComplete()`; with
      `'permissive'` or no option it is still rejected; the complete `builtIns` map removes only
      `ask_user_input` from the request's tool list. Stop and return to AR if any fails.

Probe result (scratch script, built llm-runtime, scripted provider): `'final_text'` completed in
1 request via `complete()` and `streamComplete()` with exact output saved once; `'permissive'` and
the default ended `max_iterations` after 3 requests; the full map removed only `ask_user_input`
(12 → 11 tools). Passed.

### 2. llm-runtime

- [x] `src/types.ts`: add `'final_text'` to `LLMRuntimeDefaultTextResponseMode` with a doc comment.
- [x] `src/runtime.ts`: map to the loop mode and accept plain text as above.
- [x] `tests/llm`: `'final_text'` plain reply completes (both entry points, one model call, text
      saved once); `'permissive'` and default still reject; `stopKind: 'length'` still rejected;
      mutation `completionGate` still enforced.
- [x] `README.md` Completion section (stop rules README:189-204 and result list), `types.ts` doc
      comment describing all three values, `.wiki/entities/public-types.md`, and a new
      `## [Unreleased]` / Added entry in `CHANGELOG.md`.
- [x] `npm test`, `npm run build`.

Milestone: llm-runtime `8c780cb` — `npm run check`, `npm test` 300/300, `npm run build` passed.

### 3. agent-cli

- [x] `core/agent-runtime.ts`: pass `'final_text'`; `humanInputAvailable` with the full map.
- [x] `core/agent-files.ts`: final-reply prompt lines.
- [x] `cli/src/turn-executor.ts`: pass `humanInputAvailable: Boolean(inputPrompt)`.
- [x] Unit tests (`tests/unit/agent-runtime.test.js`, `agent-files.test.js`) for the changed rules.
- [x] Scripted e2e (`tests/e2e/plain-final-reply.e2e.test.js`, added to `test:e2e`): a reply with
      `@name` lines and a tag is stdout exactly and saved once, in one request, streaming and
      stream-off; a plain reply after a read tool ends the turn; a one-shot non-TTY request offers
      every other built-in but not `ask_user_input`. Unfinished plan steps continuing is covered by
      the existing `live-turn-progress` scenario "finishes with one plain-text reply after fixing a
      failed check" (narration after a write gets the plan continuation instruction).
- [x] `README.md`, `.wiki/flows/chat-turn-lifecycle.md`; superseded note in
      `.docs/reqs/2026/12/09/req-live-turn-progress.md`; rebuild `bin/agent-cli.js`.
- [x] `npm run check`, `npm run build`, `npm run electron:build`.

## Architecture review

AR fixed: a full `builtIns` map replaces the allowlist-breaking partial map; a new
`'final_text'` value replaces redefining `'permissive'`; ending kind is measured; the trimmed compare
is dropped. Rerun result passed (round 2). Wording fixes from round 2 applied: rlpCRM evidence,
Scenario 1 measurement, CHANGELOG/docs targets.

AR risk: non-low — the default turn ending changes for CLI and Electron through shared core, and
agent-cli depends on an unpublished additive llm-runtime API from the local checkout.

AR review round: 2; reviewer: reused.

### 4. Live

- [ ] Run `.docs/tests/test-plain-final-reply.md`.
