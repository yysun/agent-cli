/**
 * Scripted loopback checks of the built CLI's turn ending, matching Claude Code and Codex:
 * a plain reply ends the turn, stdout is that reply verbatim, and the chat saves it once.
 * Runs without a terminal (execFile), so `ask_user_input` must not be offered.
 */
import { execFile } from 'node:child_process';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { createTestRoot, removeTestRoot } from '../helpers/test-root.js';
import { startScriptedProvider, toolCall } from '../helpers/scripted-provider.js';

const project = fileURLToPath(new URL('../../', import.meta.url));
const execute = promisify(execFile);
const reply = '@receiver Please draft a two-sentence Kyoto plan.\n\nThe brief is above. <world>pass</world>';
const otherBuiltIns = ['shell_cmd', 'load_skill', 'web_fetch', 'read_file', 'write_file', 'list_files',
  'search_files', 'create_directory', 'path_exists'];

async function withFixture(rounds, test) {
  const root = await realpath(await createTestRoot('agent-cli-plain-reply-'));
  const provider = await startScriptedProvider((body, index) => {
    expect(rounds[index], `scripted model round ${index + 1}`).toBeDefined();
    return rounds[index];
  });
  try {
    await writeFile(path.join(root, 'notes.txt'), 'Kyoto: temples, markets.');
    const env = {
      ...process.env,
      AGENT_CLI_PROVIDER: 'openai-compatible',
      AGENT_CLI_MODEL: 'fixture',
      AGENT_CLI_TOOL_PERMISSION: 'auto',
      OPENAI_COMPATIBLE_API_KEY: 'loopback-test',
      OPENAI_COMPATIBLE_BASE_URL: provider.baseUrl,
    };
    const run = (message, ...flags) => execute(process.execPath,
      [path.join(project, 'bin/agent-cli.js'), '--workspace', root, '--new-chat', ...flags, message],
      { cwd: root, env, timeout: 12000 });
    const savedReplies = async (result) => {
      const chatId = /^chat_id=(\S+)$/mu.exec(result.stderr)?.[1];
      const file = path.join(root, '.agent-world', 'chats', chatId, 'messages.jsonl');
      const history = (await readFile(file, 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
      return history.filter((message) => message.role === 'assistant' && message.content).map((message) => message.content);
    };
    await test({ run, provider, savedReplies });
  } finally {
    await provider.close();
    await removeTestRoot(root);
  }
}

it.each(['streaming', 'stream-off'])('prints a plain reply verbatim after one request and saves it once (%s)', async (mode) => {
  await withFixture([reply], async ({ run, provider, savedReplies }) => {
    const result = await run('Brief the receiver.', ...(mode === 'stream-off' ? ['--stream-off'] : []));

    expect(result.stdout).toBe(reply + '\n');
    expect(provider.requests).toHaveLength(1);
    expect(await savedReplies(result)).toEqual([reply]);
  });
});

it('ends on a plain reply after read-only tool work', async () => {
  await withFixture([
    [toolCall('read-notes', 'read_file', { filePath: 'notes.txt' })],
    'Kyoto notes mention temples and markets.',
  ], async ({ run, provider, savedReplies }) => {
    const result = await run('Summarize notes.txt.', '--stream-off');

    expect(result.stdout).toBe('Kyoto notes mention temples and markets.\n');
    expect(provider.requests).toHaveLength(2);
    expect(await savedReplies(result)).toEqual(['Kyoto notes mention temples and markets.']);
  });
});

it('offers every built-in except ask_user_input without a terminal, so a question is the reply', async () => {
  const question = 'Which city and dates should the trip cover?';
  await withFixture([question], async ({ run, provider, savedReplies }) => {
    const result = await run('Plan a trip.', '--stream-off');

    const tools = provider.requests[0].tools.map((tool) => tool.function.name);
    expect(tools).not.toContain('ask_user_input');
    expect(tools).toEqual(expect.arrayContaining(otherBuiltIns));
    expect(result.stdout).toBe(question + '\n');
    expect(await savedReplies(result)).toEqual([question]);
  });
});
