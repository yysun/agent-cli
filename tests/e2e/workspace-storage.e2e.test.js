/** Exercise storage isolation and chat resume through the built CLI using a local fixture. */
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { startScriptedProvider } from '../helpers/scripted-provider.js';
import { createTestRoot, readJson, removeTestRoot, writeSkill } from '../helpers/test-root.js';

const cli = fileURLToPath(new URL('../../bin/agent-cli.js', import.meta.url));
const execute = promisify(execFile);

it('starts fresh beside legacy data and resumes only its own chats', async () => {
  const root = await createTestRoot();
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'project');
  const provider = await startScriptedProvider((_, index) => index === 0 ? 'First reply' : 'Second reply');
  try {
    for (const [folder, name] of [[home, 'personal'], [workspace, 'project']]) {
      const legacy = path.join(folder, '.agent-world', 'skills', name);
      await mkdir(legacy, { recursive: true });
      await writeFile(path.join(legacy, 'SKILL.md'), `---\nname: legacy-${name}\ndescription: Old skill\n---\n`);
      await writeSkill(folder, name, { name: `current-${name}`, description: 'Current skill' });
    }
    const oldRoot = path.join(workspace, '.agent-world');
    const oldPointer = path.join(oldRoot, 'chats', 'current.json');
    await mkdir(path.dirname(oldPointer));
    await writeFile(oldPointer, '{"chatId":"old-chat"}');
    await writeFile(path.join(oldRoot, 'world.json'), '{invalid');
    const run = (...args) => execute(process.execPath, [cli, '--workspace', workspace, ...args], {
      cwd: root,
      env: {
        ...process.env, HOME: home, USERPROFILE: home, AGENT_CLI_GLOBAL_SKILLS: 'true',
        AGENT_CLI_PROVIDER: 'openai-compatible', AGENT_CLI_MODEL: 'fixture',
        OPENAI_COMPATIBLE_API_KEY: 'loopback-test', OPENAI_COMPATIBLE_BASE_URL: provider.baseUrl,
      },
      timeout: 12000,
    });

    const first = await run('Begin');
    expect(first.stdout).toBe('First reply\n');
    expect(first.stderr).toContain('current-project');
    expect(first.stderr).toContain('current-personal');
    expect(first.stderr).not.toMatch(/legacy-|agent world|world\.json/i);
    expect(JSON.stringify(provider.requests[0].messages)).not.toContain('legacy-');
    const chats = path.join(workspace, '.agent-cli', 'chats');
    const { chatId } = await readJson(path.join(chats, 'current.json'));
    expect(chatId).not.toBe('old-chat');
    await run('--chat-id', chatId, 'Continue');
    expect(provider.requests[1].messages).toContainEqual(expect.objectContaining({
      role: 'assistant', content: 'First reply',
    }));
    expect(await readFile(path.join(chats, chatId, 'messages.jsonl'), 'utf8')).toContain('Second reply');
    expect(await readFile(oldPointer, 'utf8')).toBe('{"chatId":"old-chat"}');
    expect(await readdir(path.dirname(oldPointer))).toEqual(['current.json']);
  } finally {
    await provider.close();
    await removeTestRoot(root);
  }
});
