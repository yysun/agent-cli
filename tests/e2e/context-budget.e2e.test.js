/** Inspect actual requests and saved chats from both CLI modes against a loopback provider. */
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { startScriptedProvider, toolCall } from '../helpers/scripted-provider.js';
import { createTestRoot, readJson, removeTestRoot } from '../helpers/test-root.js';

const cli = fileURLToPath(new URL('../../bin/agent-cli.js', import.meta.url));
const contents = 'start' + 'sample'.repeat(2500) + 'MIDDLE-MARKER' + 'data'.repeat(4000) + 'end';
let root, provider, first;
const run = (stream, ...flags) => promisify(execFile)(process.execPath, [
  cli, '--tool-permission', 'auto', ...(stream ? [] : ['--stream-off']), ...flags, 'Check the sample.',
], {
  cwd: root, timeout: 12000,
  env: { HOME: root, PATH: process.env.PATH, AGENT_CLI_PROVIDER: 'openai-compatible', AGENT_CLI_MODEL: 'fixture',
    OPENAI_COMPATIBLE_API_KEY: 'fixture', OPENAI_COMPATIBLE_BASE_URL: provider.baseUrl },
});

async function transcript() {
  const chats = path.join(root, '.agent-cli', 'chats');
  const { chatId } = await readJson(path.join(chats, 'current.json'));
  const data = await readFile(path.join(chats, chatId, 'messages.jsonl'), 'utf8');
  return data.trim().split('\n').map(line => JSON.parse(line));
}

beforeEach(async () => {
  root = await createTestRoot();
  await writeFile(path.join(root, '.env'), 'AGENT_CLI_CONTEXT_BUDGET=4096\n');
  await writeFile(path.join(root, 'AGENTS.md'), 'Keep the original workspace instruction.');
  first = null;
  provider = await startScriptedProvider((_, i) => i === 0 && first ? [first] : 'Done');
});
afterEach(async () => {
  await provider.close();
  await removeTestRoot(root);
});

it.each([true, false])('bounds the tool follow-up only and resumes from full history (stream=%s)', async stream => {
  first = toolCall('read-1', 'read_file', { filePath: 'sample.txt' });
  await writeFile(path.join(root, 'sample.txt'), contents);
  await run(stream);
  expect(provider.requests).toHaveLength(2);
  const { messages } = provider.requests[1];
  expect(messages[0].content).toContain('Keep the original workspace instruction.');
  expect(messages.at(-3)).toMatchObject({ role: 'user', content: 'Check the sample.' });
  expect(messages.at(-2).tool_calls[0].id).toBe(messages.at(-1).tool_call_id);
  expect(messages.at(-1).content).toMatch(/start[\s\S]*Tool output compacted[\s\S]*end/);
  expect(messages.at(-1).content).not.toContain('MIDDLE-MARKER');
  expect(messages.at(-1).content.length).toBeLessThan(4096 * 3);
  const saved = await transcript();
  expect(saved.map(m => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
  expect(saved[2].content).toContain(contents);
  await run(stream, '--context-budget', '32000');
  expect(provider.requests[2].messages.find(m => m.role === 'tool').content).toContain(contents);
  // Two plain replies and the intervening user follow the result. A four-message tail starts inside the batch.
  await run(stream, '--past-messages', '4');
  expect(provider.requests[3].messages.some(m => m.role === 'tool')).toBe(false);
  expect((await transcript()).filter(m => m.role === 'tool')).toHaveLength(1);
});

it.each([true, false])('saves a completed write once if the next request cannot fit (stream=%s)', async stream => {
  first = toolCall('write-1', 'write_file', { filePath: 'sample.txt', mode: 'create', content: contents });
  await expect(run(stream)).rejects.toMatchObject({ stderr: expect.stringContaining('Increase --context-budget') });
  expect(provider.requests).toHaveLength(1);
  expect(await readFile(path.join(root, 'sample.txt'), 'utf8')).toBe(contents);
  const saved = await transcript();
  expect(saved.map(m => m.role)).toEqual(['user', 'assistant', 'tool']);
  expect(saved[1].tool_calls[0].function.arguments).toContain(contents);
  expect(saved[2].tool_call_id).toBe(saved[1].tool_calls[0].id);
  await run(stream, '--context-budget=32000');
  expect(provider.requests).toHaveLength(2);
  const history = provider.requests[1].messages;
  expect(history.filter(m => m.role === 'tool')).toHaveLength(1);
  expect(history.find(m => m.tool_calls)?.tool_calls[0].function.arguments).toContain(contents);
  expect((await transcript()).filter(m => m.role === 'tool')).toHaveLength(1);
});

it('fails before any request when the budget is invalid or cannot fit instructions', async () => {
  await expect(run(true, '--context-budget', '0')).rejects.toMatchObject({ stderr: expect.stringContaining('positive integer') });
  await expect(run(false, '--context-budget', '10')).rejects.toMatchObject({ stderr: expect.stringContaining('Increase --context-budget') });
  expect(provider.requests).toHaveLength(0);
});
