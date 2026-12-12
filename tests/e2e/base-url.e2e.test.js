/** Verify the built CLI routes requests to the selected API root without changing workspace defaults. */
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { startScriptedProvider } from '../helpers/scripted-provider.js';
import { createTestRoot, removeTestRoot } from '../helpers/test-root.js';

const cli = fileURLToPath(new URL('../../bin/agent-cli.js', import.meta.url));
const execute = promisify(execFile);

it('routes both providers through --base-url and restores the default on the next invocation', async () => {
  const root = await createTestRoot();
  const paths = [];
  const server = await startScriptedProvider((_, index, url) => {
    paths.push(url);
    return `Reply ${index}`;
  });
  try {
    const envFile = path.join(root, '.env');
    const settings = [
      'AGENT_CLI_PROVIDER=openai-compatible',
      'AGENT_CLI_MODEL=fixture',
      'OPENAI_COMPATIBLE_API_KEY=fixture-key',
      `OPENAI_COMPATIBLE_BASE_URL=${server.baseUrl}`,
    ].join('\n');
    await writeFile(envFile, settings);
    const run = (...flags) => execute(process.execPath, [cli, ...flags, 'Hello'], {
      cwd: root,
      env: { HOME: root, USERPROFILE: root, PATH: process.env.PATH },
      timeout: 10000,
    });
    await run('--base-url', `${server.baseUrl}/gateway/`);
    await run('--provider', 'ollama', `--base-url=${server.baseUrl}/local`, '--stream-off');
    await run();
    expect(paths).toEqual(['/v1/gateway/chat/completions', '/v1/local/chat/completions', '/v1/chat/completions']);
    expect(await readFile(envFile, 'utf8')).toBe(settings);
  } finally {
    await server.close();
    await removeTestRoot(root);
  }
});
