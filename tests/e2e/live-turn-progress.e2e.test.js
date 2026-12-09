/**
 * Scripted loopback checks of the built CLI and Electron turn checklist.
 *
 * The checklist is model-maintained (`update_plan` with the whole list of steps and statuses): it is
 * shown on stderr and in Electron, never decides when the turn ends, and stays out of saved history.
 * A reply without a tool call ends the turn and is printed as written.
 */
import { execFile } from 'node:child_process';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright';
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
    await test({ root, run, packageFile, provider });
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
    const chatRoot = path.join(root, '.agent-world', 'chats', chatId);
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

    const messagesFile = path.join(root, '.agent-world', 'chats', currentChatId(result), 'messages.jsonl');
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

it('updates one Electron card, preserves verified progress on denial, then clears it on new chat', async () => {
  await withFixture([
    [plan({ [INSPECT]: 'in_progress', [CHANGE]: 'pending' }), readPackage()],
    [plan({ [INSPECT]: 'completed', [CHANGE]: 'in_progress' })],
    [writePackage()],
    [plan({ [INSPECT]: 'in_progress', [CHANGE]: 'pending' }), readPackage('read-again')],
    [toolCall('question', 'ask_user_input', {
      type: 'single-select',
      questions: [{
        header: 'Version',
        id: 'version',
        question: 'Which fixture version should be used?',
        options: [
          { id: 'new', label: 'Use version 2', description: 'Update the fixture package.' },
          { id: 'old', label: 'Keep version 1', description: 'Keep the existing fixture package.' },
        ],
      }],
    })],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'question')?.content).toContain('"new"');
      return [plan({ [INSPECT]: 'completed', [CHANGE]: 'in_progress' }), writePackage('write-again')];
    },
    [plan({ [INSPECT]: 'completed', [CHANGE]: 'completed' })],
    'The fixture now uses version 2.\n\nNext step: Run the fixture checks.',
  ], async ({ root, provider, packageFile }) => {
    const profile = path.join(root, 'electron-profile');
    const app = await electron.launch({
      args: [path.join(project, 'electron'), `--user-data-dir=${profile}`],
      cwd: root,
      env: runtimeEnv(provider.baseUrl),
      timeout: 12000,
    });

    try {
      const actualProfile = await app.evaluate(({ app }) => app.getPath('userData'));
      expect(actualProfile).toBe(profile);
      const page = await app.firstWindow();
      await page.locator('#message-input').waitFor();
      await page.evaluate(async (workspaceRoot) => {
        if (!window.agentCliDesktop) throw Error('Missing desktop bridge.');
        const actual = await window.agentCliDesktop.getWorkspace();
        if (actual.workspaceRoot !== workspaceRoot) {
          await window.agentCliDesktop.selectWorkspace({ workspaceRoot });
        }
      }, root);
      await page.reload();

      await page.getByLabel('Tool permission').selectOption('ask');
      await page.getByLabel('Message input').fill('Inspect and update the fixture version.');
      await page.getByRole('button', { name: 'Send message' }).click();

      const approval = page.getByRole('region', { name: 'Tool approval request' });
      const card = page.getByRole('region', { name: 'Execution plan' });
      await approval.getByText('read_file', { exact: true }).first().waitFor();
      await approval.getByRole('button', { name: 'Approve' }).click();
      await approval.getByText('write_file', { exact: true }).first().waitFor();
      await card.getByText('Completed', { exact: true }).waitFor();
      const cardElement = await card.elementHandle();
      expect(await card.count()).toBe(1);

      await approval.getByRole('button', { name: 'Deny' }).click();
      await card.getByText('Plan stopped', { exact: true }).waitFor();
      await page.waitForFunction(() => !document.querySelector('#send-button')?.disabled);
      expect(await cardElement.evaluate((node) => node.isConnected)).toBe(true);
      expect(await card.getByText('Tool approval did not go through.').count()).toBe(1);
      expect(await card.getByText('Completed', { exact: true }).count()).toBe(1);
      expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);

      await page.getByRole('button', { name: 'New chat' }).click();
      await card.waitFor({ state: 'detached' });

      await page.getByLabel('Tool permission').selectOption('auto');
      await page.getByLabel('Message input').fill('Inspect and update to the version I choose.');
      await page.getByRole('button', { name: 'Send message' }).click();
      await card.getByText('Plan · waiting for input', { exact: true }).waitFor();
      expect(await card.getByText('Completed', { exact: true }).count()).toBe(0);
      await page.getByText('Use version 2', { exact: true }).click();
      await page.getByRole('button', { name: 'Submit' }).click();
      await card.getByText('Plan complete', { exact: true }).waitFor();
      await page.getByText(/Next step: Run the fixture checks\./u).waitFor();
      expect(await readFile(packageFile, 'utf8')).toBe(changedPackage);

      await page.reload();
      await page.getByText(/Next step: Run the fixture checks\./u).waitFor();
      expect(await card.count()).toBe(0);
    } finally {
      await app.close();
    }
  });
}, 30000);
