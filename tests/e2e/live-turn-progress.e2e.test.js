/** Scripted loopback checks of the built CLI and Electron progress across runtime modes. */
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, open, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright';
import { expect, it } from 'vitest';
import { createTestRoot, removeTestRoot, writeSkill } from '../helpers/test-root.js';
import { startScriptedProvider, toolCall } from '../helpers/scripted-provider.js';

const project = fileURLToPath(new URL('../../', import.meta.url));
const execute = promisify(execFile);
const originalPackage = '{"version":"1.0.0"}';
const changedPackage = '{"version":"2.0.0"}';
const change = { label: 'Update the fixture version', tool: 'write_file', target: './package.json' };
const inspect = { label: 'Inspect the current version', tool: 'read_file', target: 'package.json' };
const plan = (...steps) => toolCall('set-plan', 'update_plan', { action: 'set', steps });
const advance = (id) => toolCall(id, 'update_plan', { action: 'advance' });
const writePackage = () => toolCall('write-package', 'write_file', { filePath: 'package.json', content: changedPackage });
const readPackage = () => toolCall('read-package', 'read_file', { filePath: 'package.json' });
const answer = (content) => toolCall('answer', 'final_answer', { answer: content });
const checkParameters = (expectedVersion) => [
  '-e',
  'const version = JSON.parse(require("node:fs").readFileSync("package.json", "utf8")).version; process.exit(version === process.argv[1] ? 0 : 1);',
  expectedVersion,
];
const verify = (expectedVersion = '2.0.0') => ({
  label: 'Verify the fixture version',
  tool: 'shell_cmd',
  target: process.execPath,
  parameters: checkParameters(expectedVersion),
});
const runCheck = (expectedVersion) => toolCall('verify-package', 'shell_cmd', {
  command: process.execPath,
  parameters: checkParameters(expectedVersion),
});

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
    const runCombined = async (message) => {
      const file = path.join(root, 'terminal-output.txt');
      const output = await open(file, 'w');
      try {
        const child = spawn(process.execPath, args(message, ['--new-chat']), {
          ...options,
          stdio: ['ignore', output.fd, output.fd],
          signal: AbortSignal.timeout(12000),
        });
        const [code] = await once(child, 'close');
        expect(code).toBe(0);
        return await readFile(file, 'utf8');
      } finally {
        await output.close();
      }
    };
    await test({ root, run, runCombined, packageFile, provider });
  } finally {
    await provider.close();
    await removeTestRoot(root);
  }
}

function currentChatId(output) {
  return /^chat_id=(\S+)$/mu.exec(output.stderr)?.[1];
}

it('keeps exact direct answers to a single round and gives the model conditional next-step guidance', async () => {
  await withFixture([(request) => {
    const instructions = request.messages.filter((message) => message.role === 'system');
    expect(instructions.some((message) => message.content.includes('Next step:'))).toBe(true);
    expect(request.tools.some((tool) => tool.function.name === 'update_plan')).toBe(true);
    return [answer('exact answer')];
  }], async ({ run, provider }) => {
    const result = await run('Return exactly: exact answer', '--new-chat');
    expect(result.stdout).toBe('exact answer\n');
    expect(result.stderr).not.toContain('Plan');
    expect(provider.requests).toHaveLength(1);
  });
});

it('shows failed verification and replays real tool history without plan metadata', async () => {
  const final = 'Updated the fixture. Verification failed.\n\nNext step: Inspect the verification script.';
  await withFixture([
    [plan(change, verify('3.0.0')), writePackage()],
    [advance('finish-write'), runCheck('3.0.0')],
    [advance('invalid-finish-check')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'invalid-finish-check')?.content)
        .toContain('"accepted":false');
      return [answer(final)];
    },
    (request) => {
      const history = JSON.stringify(request.messages.filter((message) => message.role !== 'system'));
      expect(history).not.toContain('update_plan');
      expect(history).not.toContain('set-plan');
      expect(history).toContain('write-package');
      expect(history).toContain('verify-package');
      expect(request.messages.some((message) => message.role === 'tool' && message.tool_call_id === 'write-package'))
        .toBe(true);
      return [answer('Follow-up received.')];
    },
  ], async ({ root, run, packageFile, provider }) => {
    const result = await run('Update the package and verify it.', '--new-chat', '--stream-trace');
    expect(result.stdout).toBe(final + '\n');
    expect(result.stderr).toMatch(/Update the fixture version \[Completed\]/u);
    expect(result.stderr).toMatch(/Verify the fixture version \[Unfinished\]/u);
    expect(result.stderr).toContain('A command failed');
    expect(result.stderr).not.toContain('Verify the fixture version [Completed]');
    expect(await readFile(packageFile, 'utf8')).toBe(changedPackage);

    const chatId = currentChatId(result);
    expect(chatId).toBeDefined();
    const chatRoot = path.join(root, '.agent-world', 'chats', chatId);
    for (const file of ['messages.jsonl', 'events.jsonl']) {
      const contents = await readFile(path.join(chatRoot, file), 'utf8');
      expect(contents).not.toMatch(/update_plan|set-plan|Verify the fixture version/u);
    }

    const followUp = await run('What happened?', '--chat-id', chatId);
    expect(followUp.stdout).toBe('Follow-up received.\n');
    expect(provider.requests).toHaveLength(5);
  });
});

it('finishes a passing verification at a cost of one extra model round', async () => {
  await withFixture([
    [writePackage()], [runCheck('2.0.0')], [answer('Verified.')],
    [plan(change, verify()), writePackage()],
    [advance('finish-write'), runCheck('2.0.0')],
    [advance('finish-check')],
    [answer('Verified.')],
  ], async ({ run, provider, packageFile }) => {
    await run('Update and verify without progress.', '--new-chat');
    const baseline = provider.requests.length;
    expect(baseline).toBe(3);
    await writeFile(packageFile, originalPackage);
    const result = await run('Update and verify with progress.', '--new-chat', '--stream-off');
    expect(result.stdout).toBe('Verified.\n');
    expect(result.stderr).toMatch(/Verify the fixture version \[Completed\]/u);
    expect(result.stderr).toContain('Plan complete');
    expect(provider.requests.length - baseline).toBe(4);
  });
});

it.each(['streaming', 'stream-off'])('finishes with one plain-text reply after fixing a failed check (%s)', async (mode) => {
  const flags = mode === 'stream-off' ? ['--stream-off'] : [];
  const final = 'Updated the fixture to 2.0.0 and verified the result.';
  const narration = 'Let’s verify the fixture now.';
  const correction = { ...change, label: 'Correct the fixture version' };
  const recheck = { ...verify(), label: 'Recheck the fixture version' };
  const reason = 'The check found the wrong version. Correct it and run the same check again.';
  const check = (id) => toolCall(id, 'shell_cmd', {
    command: process.execPath,
    parameters: checkParameters('2.0.0'),
    output_format: 'json',
  });
  await withFixture([
    [plan(change, verify()), toolCall('first-write', 'write_file', { filePath: 'package.json', content: '{"version":"1.5.0"}' })],
    narration,
    (request) => {
      expect(request.messages.at(-1)).toMatchObject({ role: 'system', content: expect.stringContaining('execution plan still has required steps') });
      expect(request.messages.some((message) => message.tool_call_id === 'first-write')).toBe(true);
      return [advance('finish-first-write'), check('verify-package')];
    },
    (request) => {
      const result = request.messages.find((message) => message.tool_call_id === 'verify-package');
      expect(JSON.parse(result.content)).toMatchObject({ ok: false, exit_code: 1 });
      return [toolCall('revise', 'update_plan', { action: 'revise', steps: [correction, recheck], reason }), writePackage()];
    },
    [advance('finish-correction'), check('verify-retry')],
    (request) => {
      const result = request.messages.find((message) => message.tool_call_id === 'verify-retry');
      expect(JSON.parse(result.content)).toMatchObject({ ok: true, exit_code: 0 });
      return final;
    },
  ], async ({ run, root, packageFile, provider }) => {
    const result = await run('Update the fixture version to 2.0.0 and verify it.', '--new-chat', ...flags);
    expect(await readFile(packageFile, 'utf8')).toBe(changedPackage);
    expect(result.stderr).toContain('A command failed');
    expect(result.stderr).toContain('Recheck the fixture version [Completed]');
    expect(result.stderr).toContain('Plan complete');
    expect(result.stdout).toBe(final + '\n');
    expect(provider.requests).toHaveLength(6);

    const messagesFile = path.join(root, '.agent-world', 'chats', currentChatId(result), 'messages.jsonl');
    const history = (await readFile(messagesFile, 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
    const replies = history.filter((message) => message.role === 'assistant' && message.content);
    expect(replies.map((message) => message.content)).toEqual([final]);
  });
});

it('reports unfinished work when the model repeats narration for the same step', async () => {
  const narration = 'I will run the check next.';
  await withFixture([
    [plan(change, verify()), writePackage()],
    [advance('finish-write')],
    narration,
    narration,
  ], async ({ run, provider }) => {
    const result = await run('Update and verify the package.', '--new-chat', '--stream-off');
    expect(result.stderr).toContain('Verify the fixture version [Unfinished]');
    expect(result.stdout).toContain('The plan still has unfinished work.');
    expect(result.stdout).not.toContain(narration);
    expect(provider.requests).toHaveLength(4);
  });
});

it.each(['streaming', 'stream-off'])('does not advance after a malformed batch (%s)', async (mode) => {
  const flags = mode === 'stream-off' ? ['--stream-off'] : [];
  await withFixture([
    [plan(change, verify()), writePackage()],
    [toolCall('malformed', 'write_file', '[]')],
    [advance('unsafe-advance')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'unsafe-advance')?.content)
        .toContain('"accepted":false');
      return [answer('The follow-up write could not run.')];
    },
  ], async ({ run }) => {
    const result = await run('Update and verify the package.', '--new-chat', ...flags);
    expect(result.stderr).toContain('A tool batch was rejected');
    expect(result.stderr).not.toContain('Update the fixture version [Completed]');
  });
});

it('lets a read-only plan progress and rejects a write under the existing read permission', async () => {
  await withFixture([
    [plan(inspect, change), readPackage()],
    [advance('finish-inspection'), writePackage()],
    [answer('The write was blocked.')],
  ], async ({ run, packageFile }) => {
    const result = await run('Inspect and update the package.', '--new-chat', '--tool-permission', 'read');
    expect(result.stderr).toContain('Inspect the current version [Completed]');
    expect(result.stderr).toContain('Update the fixture version [Unfinished]');
    expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);
  });
});

it('requires evidence that matches the active step', async () => {
  await withFixture([
    [plan(change, verify()), readPackage()],
    [advance('unsupported-advance')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'unsupported-advance')?.content)
        .toContain('"accepted":false');
      return [answer('I inspected the file and made no change.')];
    },
  ], async ({ run, packageFile }) => {
    const result = await run('Inspect and update the package.', '--new-chat');
    expect(result.stderr).toContain('Update the fixture version [Unfinished]');
    expect(result.stderr).not.toContain('Plan complete');
    expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);
  });
});

it('requires the declared file target even when a different write succeeds', async () => {
  await withFixture([
    [plan(change, verify()), toolCall('wrong-file', 'write_file', { filePath: 'unrelated.txt', content: 'written' })],
    [advance('wrong-target-advance')],
    [answer('The requested package was not changed.')],
  ], async ({ run, packageFile, root }) => {
    const result = await run('Update and verify the package.', '--new-chat');
    expect(result.stderr).toContain('Update the fixture version [Unfinished]');
    expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);
    expect(await readFile(path.join(root, 'unrelated.txt'), 'utf8')).toBe('written');
  });
});

it('rejects a successful but different verification command and settles before the final reply', async () => {
  const final = 'Version updated.\n\nNext step: Run the version check.';
  await withFixture([
    [plan(change, verify()), writePackage()],
    [advance('finish-write'), toolCall('version-command', 'shell_cmd', { command: process.execPath, parameters: ['--version'] })],
    [advance('wrong-command-advance')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'version-command')?.content).toContain('exit_code: 0');
      expect(request.messages.find((message) => message.tool_call_id === 'wrong-command-advance')?.content)
        .toContain('"accepted":false');
      return [answer(final)];
    },
  ], async ({ runCombined }) => {
    const terminal = await runCombined('Update and verify the package.');
    expect(terminal).toContain('Verify the fixture version [Unfinished]');
    expect(terminal).not.toContain('Verify the fixture version [Completed]');
    expect(terminal.endsWith(final + '\n')).toBe(true);
  });
});

it.skipIf(process.platform === 'win32')('distinguishes shell working directories with significant spaces', async () => {
  const command = process.execPath;
  const parameters = ['-e', 'process.exit(require("node:fs").existsSync("marker") ? 0 : 1)'];
  const expected = { label: 'Verify the intended directory', tool: 'shell_cmd', target: command, parameters, directory: 'verify' };
  await withFixture([
    [plan(change, expected), writePackage()],
    [advance('finish-write'), toolCall('wrong-directory', 'shell_cmd', { command, parameters, directory: 'verify ' })],
    [advance('wrong-directory-advance')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'wrong-directory')?.content).toContain('exit_code: 0');
      return [answer('The intended directory was not checked.')];
    },
  ], async ({ root, run }) => {
    await mkdir(path.join(root, 'verify'));
    await mkdir(path.join(root, 'verify '));
    await writeFile(path.join(root, 'verify ', 'marker'), '');
    const result = await run('Update the package and verify the intended directory.', '--new-chat');
    expect(result.stderr).toContain('Verify the intended directory [Unfinished]');
    expect(result.stderr).not.toContain('Plan complete');
  });
});

it('matches the path the read tool used when a loaded skill resolves a relative name', async () => {
  const workspaceGuide = { label: 'Read the workspace guide', tool: 'read_file', target: 'guide.md' };
  await withFixture([
    [toolCall('load-guide', 'load_skill', { skill_id: 'fixture-guide' })],
    [plan(workspaceGuide, change), toolCall('read-guide', 'read_file', { filePath: 'guide.md' })],
    [advance('wrong-guide-advance')],
    (request) => {
      expect(request.messages.find((message) => message.tool_call_id === 'read-guide')?.content).toContain('Skill guide');
      return [answer('The workspace guide was not read.')];
    },
  ], async ({ root, run }) => {
    await writeSkill(root, 'fixture-guide', {
      name: 'fixture-guide',
      description: 'Fixture instructions for a guide.',
      body: 'Read `guide.md` for the instructions.',
    });
    await writeFile(path.join(root, 'guide.md'), 'Workspace guide');
    await writeFile(path.join(root, '.agent-world', 'skills', 'fixture-guide', 'guide.md'), 'Skill guide');
    const result = await run('Use the fixture skill, read the workspace guide, and update the package.', '--new-chat');
    expect(result.stderr).toContain('Read the workspace guide [Unfinished]');
    expect(result.stderr).not.toContain('Read the workspace guide [Completed]');
  });
});

it('uses the runtime-normalized search pattern and shell parameters', async () => {
  const search = { label: 'Find fixture JSON', tool: 'search_files', target: '.', pattern: '*.json' };
  const version = { label: 'Check Node version', tool: 'shell_cmd', target: process.execPath, parameters: ['--version'] };
  await withFixture([
    [plan(search, version), toolCall('aliased-search', 'search_files', { query: '*.json', directory: '.' })],
    [advance('finish-search'), toolCall('version', 'shell_cmd', { command: process.execPath, parameters: '--version' })],
    [advance('finish-version')],
    [answer('Found the fixture and checked Node.')],
  ], async ({ run }) => {
    const result = await run('Find the fixture JSON and check Node.', '--new-chat');
    expect(result.stderr).toContain('Find fixture JSON [Completed]');
    expect(result.stderr).toContain('Check Node version [Completed]');
    expect(result.stderr).toContain('Plan complete');
  });
});

it('distinguishes a scalar shell argument from no arguments', async () => {
  const command = process.execPath;
  const noArguments = { label: 'Run Node with no arguments', tool: 'shell_cmd', target: command };
  await withFixture([
    [plan(change, noArguments), writePackage()],
    [advance('finish-write'), toolCall('version', 'shell_cmd', { command, parameters: '--version' })],
    [advance('wrong-argument-advance')],
    [answer('The specified command was not run.')],
  ], async ({ run }) => {
    const result = await run('Update the package and run the specified command.', '--new-chat');
    expect(result.stderr).toContain('Run Node with no arguments [Unfinished]');
    expect(result.stderr).not.toContain('Plan complete');
  });
});

it('keeps completed work and explains a revision after a failed check', async () => {
  const reason = 'The build script failed, so inspect the updated file directly.';
  await withFixture([
    [plan(change, verify('3.0.0')), writePackage()],
    [advance('finish-write'), runCheck('3.0.0')],
    [toolCall('revise', 'update_plan', { action: 'revise', steps: [inspect], reason }), readPackage()],
    [advance('finish-revised-inspection')],
    [answer('The file has the requested version. The original build failed.\n\nNext step: Repair the build script.')],
  ], async ({ run }) => {
    const result = await run('Update and verify the package.', '--new-chat');
    expect(result.stderr).toContain(reason);
    expect(result.stderr).toContain('Update the fixture version [Completed]');
    expect(result.stderr).toContain('Verify the fixture version [Revised]');
    expect(result.stderr).toContain('Inspect the current version [Completed]');
    expect(result.stdout).toContain('The original build failed.');
  });
});

it('does not route a mixed clarification batch to tool execution', async () => {
  await withFixture([
    [plan(inspect, change), readPackage()],
    [toolCall('mixed-question', 'ask_user_input', {}), writePackage()],
  ], async ({ run, packageFile, provider }) => {
    await expect(run('Inspect and update the package.', '--new-chat')).rejects.toMatchObject({
      stderr: expect.stringContaining('Ask for clarification in a separate tool call.'),
    });
    expect(await readFile(packageFile, 'utf8')).toBe(originalPackage);
    expect(provider.requests).toHaveLength(2);
  });
});

it('updates one Electron card, preserves verified progress on denial, then clears it on new chat', async () => {
  await withFixture([
    [plan(inspect, change), readPackage()],
    [advance('finish-read')],
    [writePackage()],
    [plan(inspect, change), readPackage()],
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
      return [advance('finish-new-read'), writePackage()];
    },
    [advance('finish-new-write')],
    [answer('The fixture now uses version 2.\n\nNext step: Run the fixture checks.')],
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
