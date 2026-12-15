/** Use the real CLI and runtime with an isolated subscription command. No real credentials. */
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { createTestRoot, removeTestRoot } from '../helpers/test-root.js';

const cli = fileURLToPath(new URL('../../bin/agent-cli.js', import.meta.url));

it.skipIf(process.platform === 'win32')('uses Claude Code settings, stores the reply and honors a denied write', async () => {
  const root = await createTestRoot();
  const local = name => path.join(root, name);
  try {
    await writeFile(local('.env'), 'AGENT_CLI_PROVIDER=claude-code\nAGENT_CLI_MODEL=sonnet\n');
    await writeFile(local('sample.txt'), 'read-marker');
    await writeFile(local('claude'), `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('auth')) {
  console.log(JSON.stringify({loggedIn:true, authMethod:'claude.ai', apiProvider:'firstParty', subscriptionType:'pro'}));
} else {
  const data = JSON.parse(require('node:fs').readFileSync(0, 'utf8').split('\\n').at(-1));
  const last = data.messages.at(-1);
  const write = last.content === 'Change it';
  const call = write ? { name: 'write_file', arguments: '{"filePath":"sample.txt","content":"changed"}' }
    : { name: 'read_file', arguments: '{"filePath":"sample.txt"}' };
  const done = last.role === 'tool';
  const reply = done && last.content.includes('read-marker') ? args.find(a => a.startsWith('--model=')) + ' verified' : '';
  console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,
    structured_output: {reply, calls: done ? [] : [call]}}));
}
`, { mode: 0o700 });
    const run = (...flags) => promisify(execFile)(process.execPath, [cli, '--new-chat', '--verbose', ...flags], {
      cwd: root, timeout: 10000, env: { HOME: root, PATH: root + path.delimiter + process.env.PATH },
    });
    const read = await run('--model', 'opus', '--tool-permission', 'read', 'Read the sample');
    expect(read.stderr).toContain('provider=claude-code, model=opus');
    expect(read.stdout.trim()).toBe('--model=opus verified');
    const id = read.stderr.match(/chat_id=(\S+)/)[1];
    expect(await readFile(local('.agent-cli/chats/' + id + '/messages.jsonl'), 'utf8')).toContain('--model=opus verified');
    const denied = await run('--provider', 'claude-code', '--stream-off', '--tool-permission', 'ask', 'Change it');
    expect(denied.stderr).toContain('provider=claude-code, model=sonnet');
    expect(denied.stderr).toContain('interactive approval is unavailable');
    expect(denied.stdout).toBe('');
    expect(await readFile(local('sample.txt'), 'utf8')).toBe('read-marker');
  } finally {
    await removeTestRoot(root);
  }
});
