/**
 * Scripted loopback checks of the built CLI checklist and terminal progress line.
 *
 * The checklist is model-maintained (`update_plan` with the whole list of steps and statuses): it is
 * shown on stderr, never decides when the turn ends, and stays out of saved history.
 * A reply without a tool call ends the turn and is printed as written.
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
const originalPackage = '{"version":"1.0.0"}';
const changedPackage = '{"version":"2.0.0"}';
const CHANGE = 'Update the fixture version';
const VERIFY = 'Verify the fixture version';
const INSPECT = 'Inspect the current version';
let planCalls = 0;
const plan = (steps, explanation) => toolCall(`plan-${++planCalls}`, 'update_plan', {
  ...(explanation ? { explanation } : {}),
  plan: Object.entries(steps).map(([step, status]) => ({ step, status })),
});
const writePackage = (id = 'write-package') => toolCall(id, 'write_file', { filePath: 'package.json', content: changedPackage });
const readPackage = (id = 'read-package') => toolCall(id, 'read_file', { filePath: 'package.json' });
const checkParameters = (expectedVersion) => [
  '-e',
  'const version = JSON.parse(require("node:fs").readFileSync("package.json", "utf8")).version; process.exit(version === process.argv[1] ? 0 : 1);',
  expectedVersion,
];
const runCheck = (expectedVersion) => toolCall('verify-package', 'shell_cmd', {
  command: process.execPath,
  parameters: checkParameters(expectedVersion),
});
const toolNames = (request) => request.tools.map((tool) => tool.function.name);

function runtimeEnv(baseUrl) {
  return {
    ...process.env,
    AGENT_CLI_PROVIDER: 'openai-compatible',
    AGENT_CLI_MODEL: 'fixture',
    AGENT_CLI_TOOL_PERMISSION: 'auto',
    OPENAI_COMPATIBLE_API_KEY: 'loopback-test',
    OPENAI_COMPATIBLE_BASE_URL: baseUrl,
  };
}

async function withFixture(rounds, test) {
  const root = await realpath(await createTestRoot('agent-cli-live-progress-'));
  const provider = await startScriptedProvider((body, index) => {
    expect(rounds[index], `scripted model round ${index + 1}`).toBeDefined();
    return typeof rounds[index] === 'function' ? rounds[index](body) : rounds[index];
  });

  try {
    const packageFile = path.join(root, 'package.json');
    await writeFile(packageFile, originalPackage);
    const args = (message, flags) => [
      path.join(project, 'bin/agent-cli.js'), '--workspace', root, ...flags, message,
    ];
    const options = { cwd: root, env: runtimeEnv(provider.baseUrl) };
    const run = (message, ...flags) => execute(process.execPath, args(message, flags), { ...options, timeout: 12000 });
    // Exercise the built CLI with a deterministic terminal width even on a CI pipe.
    const tty = 'for (const stream of [process.stdout, process.stderr]) Object.assign(stream, { isTTY: true, columns: 80 })';
    const runTTY = (message, ...flags) => execute(process.execPath,
      ['--import', 'data:text/javascript,' + encodeURIComponent(tty), ...args(message, flags)],
      { ...options, timeout: 12000 });
    await test({ root, run, runTTY, packageFile, provider });
  } finally {
    await provider.close();
    await removeTestRoot(root);
  }
}

function currentChatId(output) {
  return /^chat_id=(\S+)$/mu.exec(output.stderr)?.[1];
}

it('ends a direct answer in one round with no control tools offered', async () => {
  await withFixture([(request) => {
    const instructions = request.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n');
    expect(instructions).toContain('Next step:');
    expect(instructions).toContain('A reply without a tool call ends your turn');
    expect(instructions).toContain('reply without calling a tool: that reply ends the turn');
    expect(toolNames(request)).toContain('update_plan');
    expect(toolNames(request)).not.toContain('final_answer');
    expect(toolNames(request)).not.toContain('blocked');
    return 'exact answer';
  }], async ({ run, provider }) => {
    const result = await run('Return exactly: exact answer', '--new-chat');
    expect(result.stdout).toBe('exact answer\n');
    expect(result.stderr).not.toContain('Plan');
    expect(provider.requests).toHaveLength(1);
  });
});

it.each([false, true])('shows a plan-only wait and slow command without saving frames (verbose=%s)', async verbose => {
  const reply = 'Command verified.';
  await withFixture([
    [plan({ [INSPECT]: 'completed', [VERIFY]: 'in_progress' })],
    async () => {
      await new Promise(resolve => setTimeout(resolve, 1250));
      return [toolCall('slow', 'shell_cmd', {
        command: process.execPath, parameters: ['-e', 'setTimeout(() => console.log("marker"), 400)'],
      })];
    },
    request => {
      expect(request.messages.at(-1).content).toContain('marker');
      return reply;
    },
  ], async ({ root, runTTY, provider }) => {
    const result = await runTTY('Check the fixture.', '--new-chat', '--stream-trace', ...(verbose ? ['--verbose'] : []));
    expect(provider.requests).toHaveLength(3);
    expect(result.stdout).toContain('Waiting for model · 0s');
    expect(result.stdout).toMatch(/Waiting for model · [1-9]\d*s · Step 2\/2/u);
    expect(result.stdout).toMatch(/Running command · [1-9]\d*s · Step 2\/2/u);
    expect(result.stdout).toMatch(/Waiting for model · [1-9]\d*s · Step 2\/2 · 1 tool\r\u001b\[2K/u);
    expect(result.stdout).toMatch(/Command verified\.\n$/u);
    if (verbose) {
      expect(result.stderr).toContain('↳ shell_cmd');
      expect(result.stderr).toContain('✓ shell_cmd');
    } else {
      expect(result.stdout).toContain('1 tool\r\u001b[2K\u001b[1A\r\u001b[2KCommand verified.\n');
    }
    expect(result.stdout.split(reply)).toHaveLength(2);
    expect(result.stdout).not.toMatch(/marker|shell_cmd|Verify the fixture/u);
    expect(result.stderr).toContain(VERIFY + ' [Working]');
    const chat = path.join(root, '.agent-cli', 'chats', currentChatId(result));
    for (const file of ['messages.jsonl', 'events.jsonl']) {
      const saved = await readFile(path.join(chat, file), 'utf8');
      expect(saved).toContain(reply);
      expect(saved).not.toMatch(/Waiting for model|Running command|Step 2\/2|\\u001b/u);
    }
  });
});

it.each([false, true])('groups completed tools between requests and clears both rows (verbose=%s)', async verbose => {
  const answer = 'Verified package.';
  const wait = async result => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return result;
  };
  await withFixture([
    [readPackage('one'), readPackage('two'), runCheck('2.0.0')],
    () => wait([plan({ [CHANGE]: 'in_progress', [VERIFY]: 'pending' })]),
    () => wait([writePackage(), toolCall('test', 'shell_cmd', { command: process.execPath, parameters: ['--test'] })]),
    () => wait(answer),
  ], async ({ root, provider, runTTY }) => {
    await writeFile(path.join(root, 'version.test.js'),
      "require('node:test')('version', () => require('node:assert/strict').equal(require('./package.json').version, '2.0.0'));");
    const result = await runTTY('Update and test.', '--new-chat', '--stream-trace', ...(verbose ? ['--verbose'] : []));
    const first = '\u001b[32m✓ 2 file reads\u001b[0m · \u001b[31m✗ 1 command failed\u001b[0m';
    const second = '\u001b[32m✓ 1 file write\u001b[0m · \u001b[32m✓ Tests passed\u001b[0m';
    const clearBoth = '\r\u001b[2K\u001b[1A\r\u001b[2K';
    expect(provider.requests).toHaveLength(4);
    expect(result.stdout.split(first)).toHaveLength(3); // Once on completion, then restored after the plan.
    expect(result.stdout).toContain(second);
    const before = result.stdout.slice(result.stdout.lastIndexOf(first), result.stdout.indexOf(second));
    expect(before).toContain('Step 1/2 · 3 tools' + clearBoth);
    const after = result.stdout.slice(result.stdout.indexOf(second));
    expect(after).toContain('Step 1/2 · 5 tools' + clearBoth);
    expect(after).not.toContain(first);
    expect(after).toMatch(/Verified package\.\n$/u);
    expect(result.stdout.split(answer)).toHaveLength(2);
    expect(result.stdout).not.toMatch(/package\.json|version\.test\.js/u);
    if (verbose) {
      expect(result.stderr).toMatch(/✗ shell_cmd \d+ms · exit 1/u);
      expect(result.stderr).toMatch(/✓ shell_cmd \d+ms · exit 0/u);
    }
    const chat = path.join(root, '.agent-cli', 'chats', currentChatId(result));
    for (const file of ['messages.jsonl', 'events.jsonl']) {
      const saved = await readFile(path.join(chat, file), 'utf8');
      expect(saved).toContain(answer);
      expect(saved).not.toMatch(/file reads|command failed|Tests passed|\\u001b/u);
    }
  });
});

it('keeps piped output and stream-off terminals free of activity frames', async () => {
  await withFixture([[readPackage()], 'Ready', [readPackage()], 'Ready'], async ({ run, runTTY }) => {
    expect((await run('Read package', '--new-chat')).stdout).toBe('Ready\n');
    expect((await runTTY('Read package', '--new-chat', '--stream-off')).stdout).toBe('Ready\n');
  });
});

it('shows the checklist, adds no model rounds, and replays history without plan messages', async () => {
  const final = 'Updated package.json to 2.0.0 and the check passed.';
  await withFixture([
    [plan({ [CHANGE]: 'in_progress', [VERIFY]: 'pending' }), writePackage()],
    [plan({ [CHANGE]: 'completed', [VERIFY]: 'in_progress' }), runCheck('2.0.0')],
    [plan({ [CHANGE]: 'completed', [VERIFY]: 'completed' })],
    final,
    (request) => {
      const history = JSON.stringify(request.messages.filter((message) => message.role !== 'system'));
      expect(history).not.toContain('update_plan');
      expect(history).toContain('write-package');
      expect(history).toContain('verify-package');
      return 'Follow-up received.';
    },
  ], async ({ root, run, packageFile, provider }) => {
    const result = await run('Update the package and verify it.', '--new-chat', '--stream-trace');
    expect(result.stdout).toBe(final + '\n');
    expect(result.stderr).toContain(`${VERIFY} [Working]`);
    expect(result.stderr).toContain(`${VERIFY} [Completed]`);
    expect(result.stderr).toContain('Plan complete');
    expect(await readFile(packageFile, 'utf8')).toBe(changedPackage);
    // One request per scripted model response: the host adds no continuation rounds.
    expect(provider.requests).toHaveLength(4);

    const chatId = currentChatId(result);
    expect(chatId).toBeDefined();
    const chatRoot = path.join(root, '.agent-cli', 'chats', chatId);
    for (const file of ['messages.jsonl', 'events.jsonl']) {
      const contents = await readFile(path.join(chatRoot, file), 'utf8');
      expect(contents).not.toMatch(/update_plan|Verify the fixture version/u);
    }

    const followUp = await run('What happened?', '--chat-id', chatId);
    expect(followUp.stdout).toBe('Follow-up received.\n');
    expect(provider.requests).toHaveLength(5);
  });
});

it.each(['streaming', 'stream-off'])('prints a plain reply with open steps and shows them Unfinished (%s)', async (mode) => {
  const flags = mode === 'stream-off' ? ['--stream-off'] : [];
  const reply = 'Updated package.json; the check has not run yet.';
  await withFixture([
    [plan({ [CHANGE]: 'in_progress', [VERIFY]: 'pending' }), writePackage()],
    reply,
  ], async ({ root, run, provider }) => {
    const result = await run('Update and verify the package.', '--new-chat', ...flags);
    expect(result.stdout).toBe(reply + '\n');
    expect(result.stderr).toContain(`${VERIFY} [Unfinished]`);
    expect(result.stderr).toContain('Plan unfinished');
    expect(result.stdout).not.toContain('unfinished work');
    expect(provider.requests).toHaveLength(2);

    const messagesFile = path.join(root, '.agent-cli', 'chats', currentChatId(result), 'messages.jsonl');
    const history = (await readFile(messagesFile, 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
    const replies = history.filter((message) => message.role === 'assistant' && message.content);
    expect(replies.map((message) => message.content)).toEqual([reply]);
  });
});

it('rejects an invalid checklist without ending the turn', async () => {
  await withFixture([
    [toolCall('bad-plan', 'update_plan', { plan: [{ step: 'A', status: 'in_progress' }, { step: 'B', status: 'in_progress' }] })],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'bad-plan')?.content).toContain('"accepted":false');
      return 'Done.';
    },
  ], async ({ run }) => {
    const result = await run('Do the task.', '--new-chat');
    expect(result.stdout).toBe('Done.\n');
    expect(result.stderr).not.toContain('Plan');
  });
});

it('keeps checklist progress when a write is blocked by read permission', async () => {
  await withFixture([
    [plan({ [INSPECT]: 'in_progress', [CHANGE]: 'pending' }), readPackage()],
    [plan({ [INSPECT]: 'completed', [CHANGE]: 'in_progress' }), writePackage()],
    'The write was blocked.',
  ], async ({ run, packageFile }) => {
    const result = await run('Inspect and update the package.', '--new-chat', '--tool-permission', 'read');
    expect(result.stdout).toBe('The write was blocked.\n');
    expect(result.stderr).toContain(`${INSPECT} [Completed]`);
    expect(result.stderr).toContain(`${CHANGE} [Unfinished]`);
    expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);
  });
});

it('reprints a replaced checklist with its new steps and explanation', async () => {
  const explanation = 'The check failed, so inspect the updated file directly.';
  await withFixture([
    [plan({ [CHANGE]: 'in_progress', [VERIFY]: 'pending' }), writePackage()],
    [plan({ [CHANGE]: 'completed', [VERIFY]: 'in_progress' }), runCheck('3.0.0')],
    [plan({ [CHANGE]: 'completed', [INSPECT]: 'in_progress' }, explanation), readPackage()],
    [plan({ [CHANGE]: 'completed', [INSPECT]: 'completed' })],
    'The file has version 2.0.0. The original check failed.',
  ], async ({ run }) => {
    const result = await run('Update and verify the package.', '--new-chat');
    expect(result.stderr).toContain(explanation);
    // Same position and status as the replaced step: printed because the label changed.
    expect(result.stderr).toContain(`2. ${INSPECT} [Working]`);
    expect(result.stderr).toContain(`2. ${INSPECT} [Completed]`);
    expect(result.stderr).toContain('Plan complete');
    expect(result.stdout).toContain('The original check failed.');
  });
});

it('without a terminal, answers a stray ask_user_input call with a tool error and continues', async () => {
  await withFixture([
    (request) => {
      expect(toolNames(request)).not.toContain('ask_user_input');
      return [toolCall('stray-question', 'ask_user_input', {}), readPackage()];
    },
    (request) => {
      expect(request.messages.some((message) => message.tool_call_id === 'stray-question')).toBe(true);
      expect(request.messages.some((message) => message.tool_call_id === 'read-package')).toBe(true);
      return 'Which version should I use?';
    },
  ], async ({ run, provider }) => {
    const result = await run('Update the package.', '--new-chat');
    expect(result.stdout).toBe('Which version should I use?\n');
    expect(provider.requests).toHaveLength(2);
  });
});
