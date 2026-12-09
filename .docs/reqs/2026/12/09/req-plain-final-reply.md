# Plain final reply, like Claude Code and Codex

Hosts that drive agent-cli one turn at a time (llm-router runs it as one agent among Claude Code and
Codex agents) need the same output contract those CLIs give: the turn ends when the model replies
without calling a tool, and stdout is that reply exactly as written.

Today a plain reply cannot end a turn unless the agent changed the workspace. `llm-runtime`'s
`complete()` runs in agent-control mode, rejects the text ("did not provide enough evidence to stop
the run") and asks again until the model calls `final_answer`. agent-cli prints that tool's `answer`,
a rewritten copy. Measured on 2026-12-09 with agent-cli 9f47813 in llm-router turns:

- Models strip host protocol from the copy: `<world>pass</world>` reached stdout 0/5 times, and
  gemma4:e4b senders lost their `@receiver` handoff line 3/3 times.
- Rejected retries cost extra model calls; 2/3 gemma sender turns failed with `max_iterations`.
- The chat history keeps the rejected text and the copy, so later turns resend the reply twice.
- In a one-shot run without a terminal, `ask_user_input` cancels the turn and agent-cli exits 0 with
  empty stdout (1/9 sender turns), where Claude Code or Codex would ask in their reply.

A scratch build that accepts the first plain reply and prompts for plain final replies kept the
marker in 15/16 direct turns with one model call each.

## Acceptance criteria

- [ ] A model response with text and no tool calls ends the turn. With `--stream-off`, stdout is that
      text exactly (only surrounding whitespace trimmed), including `@name` lines and tags such as
      `<world>pass</world>`. No rejection retry happens, so the turn takes one model call.
- [ ] With streaming on (the default), the same reply is what the terminal shows (printed when
      accepted, not token by token).
- [ ] The saved chat holds that reply once, and it equals what was printed.
- [ ] Tool use is unchanged: a response with tool calls runs them and continues. A plain reply after
      read-only or mutating tools ends the turn the same way.
- [ ] A turn whose plan still has unfinished required steps does not end on a plain reply (the
      existing plan continuation applies), and `final_answer` still ends a turn with its answer, for
      partial results.
- [ ] A one-shot run with no interactive input does not offer `ask_user_input` and still offers
      every other built-in tool; a clarifying question arrives as the reply text. Interactive CLI sessions, a TTY one-shot run and Electron
      keep `ask_user_input`.
- [ ] `llm-runtime`: a `complete()` or `streamComplete()` call that passes the new
      `defaultTextResponseMode: 'final_text'` accepts a non-truncated plain reply as the final
      response (`status: 'completed'`, `output` = the text, saved once). Callers that omit the option
      or pass `'permissive'` / `'require_tool_result'` keep today's behaviour (rlpCRM already passes
      `'permissive'`), and an explicit mutation `completionGate` still
      applies. Covered by llm-runtime unit tests.
- [ ] Docs describe the new turn ending: agent-cli `README.md` and `.wiki/flows/chat-turn-lifecycle.md`;
      llm-runtime `README.md` (Completion) and `CHANGELOG.md`.
- [ ] Live, with ollama/gemma4:e4b and azure/gpt-6-luna: in every direct turn of the llm-router
      receiver and sender scenarios, stdout equals the saved reply and the turn takes one model
      call; at most 1 in 10 turns per model ends through `final_answer` (ending kind recorded per
      turn); an llm-router `direct-handoff` world with agent-cli as both sender and receiver runs a
      message and a follow-up to `== done ==`.

## Constraints

- agent-cli stays agnostic of host protocols: no knowledge of `@mentions`, stop tokens or worlds.
- No new CLI flag or setting: this is the default.
- llm-runtime changes stay backward compatible for callers that do not pass the option.
- Electron chat keeps working; its turns use the same core path.
- Without interactive input, a clarifying question is returned as the reply text with exit 0 and
  the chat saved for a follow-up answer; no structured "needs input" result or exit code (user
  decision, 2026-12-09).

## Non-goals

- Exit codes for cancelled one-shot turns (approval unavailable in `ask` mode stays as today).
- Publishing llm-runtime: agent-cli uses the local checkout through `node_modules/llm-runtime`;
  version bump, tag and publication stay with the user.
- Removing `final_answer` or the "Next step:" prompt line.

## Supersedes

- Living docs whose rules change: agent-cli `README.md` (turn ending paragraph),
  `.wiki/flows/chat-turn-lifecycle.md`; llm-runtime `README.md` Completion section.
- The rule in `req-live-turn-progress.md` that a plain reply finishes only after verified workspace
  changes (one-line superseded note).

## Blocking questions

None. The user asked for parity with Claude Code and Codex, with llm-runtime changes allowed and no
new flag (2026-12-09).
