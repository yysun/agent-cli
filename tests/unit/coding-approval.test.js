/** Preview real workspace changes through the terminal approval gate. */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { writeFile, symlink } from 'node:fs/promises';
import path from 'node:path';
import { prepareFileApproval } from '../../core/file-approval.js';
import { createCliApprovalGate, formatToolApprovalCheckpoint } from '../../cli/src/tool-approval-ui.js';
import { createTestRoot, removeTestRoot } from '../helpers/test-root.js';

let root;
beforeEach(async () => { root = await createTestRoot(); });
afterEach(async () => { await removeTestRoot(root); });

it('shows the directory and exact argv including inline code without terminal control sequences', () => {
  const parameters = ['-e', 'console.log("x")\n\x1b[2J\u202e', ' spaced arg '];
  const preview = formatToolApprovalCheckpoint({
    toolName:'shell_cmd', workspace:root, arguments:{ command:'node', parameters, directory:'src' },
  });
  expect(preview).toContain(path.join(root,'src'));
  expect(preview).toContain('console.log');
  expect(preview).toContain(' spaced arg ');
  expect(preview).not.toMatch(/[\x1b\u202e]/);
  expect(() => formatToolApprovalCheckpoint({
    toolName:'shell_cmd', arguments:{command:'node', parameters:['x'.repeat(16000)]},
  })).toThrow('Too large');
});

it.each(['edit_file', 'write_file'])('shows the complete %s change and rejects stale previews', async toolName => {
  const file = path.join(root,'main.ts');
  await writeFile(file, 'keep\nold\n');
  const args = {filePath:'main.ts', content:'keep\nnew\n', oldText:'old', newText:'new'};
  const {preview, recheck} = await prepareFileApproval(root,toolName,args);
  let output = '';
  const gate = createCliApprovalGate({
    output:{write:chunk => { output += chunk; }},
    prompt:{question:async () => { await writeFile(file, 'my work'); return 'yes'; }},
  });
  expect(await gate.requestApproval({toolName, arguments:args, filePreview:preview})).toEqual({decision:'approve'});
  expect(output).toContain('at line 2\n- "old"\n+ "new"');
  await expect(recheck()).rejects.toThrow('changed');
});

it('rejects links, unsafe paths, missing previews and large writes before prompting', async () => {
  await symlink('missing', path.join(root,'link'));
  for (const filePath of ['link','../outside']) {
    await expect(prepareFileApproval(root,'write_file',{filePath,content:'text'})).rejects.toThrow();
  }
  const {preview} = await prepareFileApproval(root,'write_file',{filePath:'file',content:'hello\n'.repeat(201)});
  for (const filePreview of [preview,undefined]) {
    expect(() => formatToolApprovalCheckpoint({toolName:'write_file', filePreview})).toThrow();
  }
});
