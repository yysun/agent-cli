/** Prepare a bounded before/after view and bind it to one frozen runtime call. */
import { replacement, workspaceFile } from 'llm-runtime/coding-tools';

type Args = Record<string, unknown>;

export async function prepareFileApproval(root: string, tool: string, args: Args) {
  const name = args.filePath ?? args.path;
  const original = await workspaceFile(root, name);
  const edit = tool === 'edit_file' ? replacement(original.content, args) : null;
  const updated = edit ? edit.updated : args.content;
  if (typeof updated !== 'string' || Buffer.from(updated).toString() !== updated || updated.includes('\0')) {
    throw new Error('Approval requires valid text');
  }
  if (!edit && args.mode === 'create' && original.content !== null) throw new Error('File already exists');
  const before = (original.content ?? '').split('\n');
  const after = updated.split('\n');
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  const preview = {
    file: original.relative,
    operation: edit ? 'edit' : original.content === null ? 'create' : 'overwrite',
    startLine: start + 1,
    removed: before.slice(start, before.length - end),
    added: after.slice(start, after.length - end),
  };
  return {
    preview,
    async recheck() {
      const current = await workspaceFile(root, name);
      if (current.content !== original.content || current.target !== original.target || current.mode !== original.mode) {
        throw new Error('File changed after preview. Read it again before requesting approval.');
      }
    },
  };
}
