# Coding Workflow

Use temporary workspaces with scripted loopback responses and the built CLI. No external model. Check actual disk contents, tool messages and terminal output.
1. Run a failing Node test, find the source, edit and rerun. Verbose stderr shows failure then success and stdout is the final reply.
2. Edit one function past line 1000. Preserve surrounding bytes.
3. Rename across two files using search and targeted edits. Ignore dependencies.
4. Add a feature and create a regression test, then run it successfully.
5. Start with an unrelated local edit. Preserve it and refuse a stale target. Verify read mode refuses edits and allows search.
Exercise the terminal approval gate with a simulated prompt and real files. Show inline code and changes, reject denial or changes during approval, and keep noninteractive ask closed.
