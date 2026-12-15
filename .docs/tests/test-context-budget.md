# Context budget and compaction

1. Use the built CLI with a local scripted provider, workspace defaults and an oversized file. In streaming and buffered modes read the file, continue and finish. Check a bounded marked excerpt, matching tool ID, intact instructions, latest task, no extra requests and a full transcript. Resume with a larger limit and recover the original.
2. Set a budget too small for the prompt. Verify an actionable failure before any model call. Check flag precedence, invalid values and exclusion of prior messages.
3. Replay a 50-round synthetic trace, including large results and multiple tools. Verify the estimated bound, recent information, ordering and intact call groups. Compare original versus prepared size. Check a small request for no change.

4. In both modes return a successful large write whose call arguments alone exceed the next budget. Verify the file, original user, call and result saved once, actionable error and no second provider call. Resume with a larger budget and see that evidence once.
