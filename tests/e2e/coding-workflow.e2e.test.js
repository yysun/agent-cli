/** Scripted provider, real CLI, tools and isolated workspaces. No model credentials. */
import { execFile } from 'node:child_process';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createTestRoot, removeTestRoot } from '../helpers/test-root.js';
import { startScriptedProvider, toolCall } from '../helpers/scripted-provider.js';
import { createCliApprovalGate } from '../../cli/src/tool-approval-ui.js';
import { runChatTurn } from '../../core/agent-runtime.js';
import { configureWorkspaceRoot, WORKSPACE_ROOT } from '../../core/paths.js';

const original = WORKSPACE_ROOT;
const cli = fileURLToPath(new URL('../../bin/agent-cli.js', import.meta.url));
const key = 'fixture-key';
let root, provider, rounds;
const put = (name, contents) => writeFile(path.join(root, name), contents);
const get = name => readFile(path.join(root, name), 'utf8');
const edit = (filePath, oldText, newText) => toolCall('edit-' + filePath,'edit_file',{filePath, oldText, newText});
const test = id => toolCall(id, 'shell_cmd', {command:process.execPath, parameters:['--test','add.test.cjs']});
const find = pattern => toolCall('find','search_content',{pattern});
const results = () => provider.requests.at(-1).messages.filter(m => m.role === 'tool').map(m => m.content);
const run = (permission = 'auto', ...flags) => promisify(execFile)(process.execPath, [
  cli, '--workspace', root, '--provider', 'openai-compatible', '--model','fixture', '--base-url', provider.baseUrl,
  '--verbose', '--tool-permission', permission, ...flags, 'Implement and test the change.',
], { cwd:root, timeout:10000, env:{PATH:'',HOME:root,OPENAI_COMPATIBLE_API_KEY:key} });

beforeEach(async () => {
  root = await realpath(await createTestRoot());
  rounds = [];
  provider = await startScriptedProvider((_,i) => rounds[i] ?? 'Finished');
});
afterEach(async () => {
  configureWorkspaceRoot(original);
  await provider.close();
  await removeTestRoot(root);
});
const check = 'require("node:assert/strict").equal(require("./add.cjs")(2,3),5);';

it('reports a failing test followed by success without changing stdout', async () => {
  await put('add.cjs','module.exports = (a,b) => a-b;');
  await put('add.test.cjs',check);
  rounds = [[test('before')],[find('a-b')],[edit('add.cjs','a-b','a+b')],[test('after')]];
  const {stdout, stderr} = await run();
  // Verbose mode already separates diagnostics and the answer with a blank line.
  expect(stdout).toBe('\nFinished\n');
  expect(stderr).toMatch(/✗ shell_cmd .*exit 1[\s\S]*✓ shell_cmd .*exit 0/);
  expect(stderr).toContain('1 match');
  expect(await get('add.cjs')).toContain('a+b');
  expect(results()[0]).toContain('status: failed');
  expect(results().at(-1)).toContain('status: success');
  expect(provider.requests[0].tools.map(t=>t.function.name)).toEqual(expect.arrayContaining(['edit_file','search_content','update_plan']));
});

it('changes one function after 1,000 lines with streaming disabled', async () => {
  const prefix = '// preserved\r\n'.repeat(1000);
  await put('long.js', prefix+'const f = () => 1;\r\n');
  rounds = [[edit('long.js', '=> 1', '=> 2')]];
  await run('auto','--stream-off');
  expect(await get('long.js')).toBe(prefix+'const f = () => 2;\r\n');
  expect(JSON.parse(results()[0]).startLine).toBe(1001);
});

it('finds and renames two references outside dependencies with an empty PATH', async () => {
  await mkdir(path.join(root,'node_modules'));
  await put('node_modules/copy.js', 'oldName');
  await put('a.js','export const oldName = 1;');
  await put('b.js','import {oldName} from "./a.js";');
  rounds = [[find('oldName')],['a.js','b.js'].map(name=>edit(name,'oldName','newName'))];
  await run();
  expect(JSON.parse(results()[0]).matches.map(row=>row.path)).toEqual(['a.js','b.js']);
  expect(await get('a.js')).toContain('newName');
  expect(await get('b.js')).toContain('newName');
  expect(await get('node_modules/copy.js')).toBe('oldName');
});

it('adds a feature and runs its new regression test', async () => {
  await put('add.cjs','module.exports = null;');
  rounds = [[edit('add.cjs','null','(a,b) => a+b')],
    [toolCall('write','write_file',{filePath:'add.test.cjs',mode:'create',content:check})],[test('verify')]];
  await run();
  expect(await get('add.test.cjs')).toBe(check);
  expect(results().at(-1)).toContain('status: success');
});

it('preserves local work and reports a stale second edit', async () => {
  await put('notes','my change\nold');
  rounds = [[edit('notes','old','new')],[toolCall('stale','edit_file',{filePath:'notes',oldText:'old',newText:'lost'})]];
  const {stderr} = await run();
  expect(await get('notes')).toBe('my change\nnew');
  expect(results().at(-1)).toContain('No exact match');
  expect(stderr).toContain('✗ edit_file');
});

it('allows read-only search, blocks editing and cancels noninteractive ask', async () => {
  await put('notes','unchanged');
  rounds = [[find('unchanged')],[edit('notes','unchanged','new')]];
  await run('read');
  expect(results()[0]).toContain('notes');
  expect(results()[1]).toContain('permission');
  const count = provider.requests.length;
  rounds[count] = [edit('notes','unchanged','new')];
  const cancelled = await run('ask');
  expect(cancelled.stdout).toBe('');
  expect(cancelled.stderr).toContain('interactive approval is unavailable');
  expect(provider.requests.length).toBe(count + 1);
  expect(await get('notes')).toBe('unchanged');
});

it.each(['yes','no','stale','batch'])('checks approved file state through the real turn loop (%s)', async mode => {
  configureWorkspaceRoot(root);
  vi.stubEnv('OPENAI_COMPATIBLE_API_KEY',key);
  await put('main.ts','old');
  const write = toolCall('write','write_file',{filePath:'main.ts',content:'other'});
  const change = edit('main.ts','old','new');
  rounds = [mode === 'batch' || mode === 'no' ? [write,change] : [change]];
  let output = '', prompts = 0;
  const approvalGate = createCliApprovalGate({output:{write:chunk=>{output+=chunk;}},prompt:{question:async () => {
    prompts++;
    if (mode === 'stale') await put('main.ts','user edit');
    return mode === 'no' && prompts === 2 ? 'n' : 'y';
  }}});
  const turn = await runChatTurn({chat:{id:'trial',messages:[]},userMessage:'edit',builtInSystemPrompt:'test',
    skillInventory:[], approvalGate, agentConfig:{provider:'openai-compatible',model:'fixture',baseUrl:provider.baseUrl,toolPermission:'ask'}});
  expect(provider.requests[0].tools.map(t=>t.function.name)).toEqual(expect.arrayContaining(['ask_user_input','search_content','edit_file']));
  expect(output).toContain('- "old"\n+ "new"');
  expect(turn.status).toBe(mode === 'no' ? 'cancelled' : 'completed');
  expect(await get('main.ts')).toBe({yes:'new',no:'old',stale:'user edit',batch:'other'}[mode]);
  if (mode === 'stale' || mode === 'batch') expect(results().at(-1)).toContain('changed after preview');
});
