/** Exercise the terminal row with deterministic elapsed time and a resizable sink. */
import { afterEach, expect, it, vi } from 'vitest';
import { CompletedActivity } from '../../cli/src/completed-activity.js';
import { summarizeToolResult } from '../../cli/src/tool-trace-renderer.js';
import { createPendingDisplay } from '../../cli/src/pending-display.js';

afterEach(() => vi.useRealTimers());

it('keeps one turn clock across tool changes and pauses, and erases the last frame', () => {
  vi.useFakeTimers();
  const output = { isTTY: true, write: vi.fn() };
  const display = createPendingDisplay(output);
  display.start({ tools: 0 });
  expect(output.write).toHaveBeenLastCalledWith('⠋ Waiting for model · 0s');
  vi.advanceTimersByTime(125);
  expect(output.write).toHaveBeenLastCalledWith('\r\u001b[2K⠙ Waiting for model · 0s');
  vi.advanceTimersByTime(2000);
  display.start({ tool: 'shell_cmd', tools: 1, step: 'Step 2/3' });
  expect(output.write).toHaveBeenLastCalledWith(expect.stringContaining('Running command · 2s · Step 2/3 · 1 tool'));
  expect(vi.getTimerCount()).toBe(1);
  display.clear();
  expect(output.write).toHaveBeenLastCalledWith('\r\u001b[2K');
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(60000);
  display.start({ tools: 2 });
  expect(output.write).toHaveBeenLastCalledWith(expect.stringContaining('Waiting for model · 1m 2s · 2 tools'));
  display.writeText('done');
  expect(output.write.mock.calls.slice(-2)).toEqual([['\r\u001b[2K'], ['done']]);
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps untrusted names off the terminal and adapts to the current width', () => {
  vi.useFakeTimers();
  const output = { isTTY: true, columns: 40, write: vi.fn() };
  const display = createPendingDisplay(output);
  display.start({ tool: 'test\n\u001b[2J', tools: 2, step: 'Step 2/3' });
  expect(output.write).toHaveBeenLastCalledWith('⠋ Running tool · 0s · Step 2/3');
  output.columns = 12;
  vi.advanceTimersByTime(1000);
  expect(output.write).toHaveBeenLastCalledWith('\r\u001b[2K⠇ 1s');
  output.columns = 2;
  vi.advanceTimersByTime(125);
  expect(output.write).toHaveBeenLastCalledWith('\r\u001b[2K⠏');
  display.clear();
});

it('never starts timers or writes frame controls for a pipe', () => {
  vi.useFakeTimers();
  const output = { write: vi.fn() };
  const display = createPendingDisplay(output);
  display.start({ tools: 0 });
  expect(vi.getTimerCount()).toBe(0);
  display.writeText('reply');
  expect(output.write.mock.calls).toEqual([['reply']]);
});

it('groups operation results and keeps failures visible on resize without replaying payloads', () => {
  vi.useFakeTimers();
  const output = { isTTY: true, columns: 100, write: vi.fn() };
  const display = createPendingDisplay(output);
  const completed = new CompletedActivity();
  for (const name of ['read_file', 'edit_file', 'read_file', 'search_content', 'search_files']) {
    completed.add(summarizeToolResult(name, { ok: true, path: 'secret', content: 'secret' }));
  }
  completed.add(summarizeToolResult('shell_cmd', { exit_code: 1, stdout: 'secret' }));
  display.start({ tools: 6, completed });
  const first = output.write.mock.calls[0][0];
  expect(first).toContain('\u001b[32m✓ 2 file reads\u001b[0m · \u001b[32m✓ 1 edit\u001b[0m');
  expect(first).toContain('✓ 2 searches');
  expect(first).toContain('\u001b[31m✗ 1 command failed\u001b[0m\n⠋ Waiting for model · 0s · 6 tools');
  expect(first).not.toContain('secret');
  vi.advanceTimersByTime(1000);
  expect(output.write.mock.calls.slice(1).every(([s]) => !s.includes('\n'))).toBe(true);
  expect(vi.getTimerCount()).toBe(1);
  output.columns = 23;
  vi.advanceTimersByTime(125);
  expect(output.write.mock.calls.at(-1)[0]).toContain('✓ 5 done\u001b[0m · \u001b[31m✗ 1 failed');
  output.columns = 9;
  vi.advanceTimersByTime(125);
  expect(output.write.mock.calls.at(-1)[0]).toMatch(/^\u001b\[31m✗ 1\u001b\[0m\n/u);
  display.writeText('answer');
  expect(output.write.mock.calls.slice(-2)).toEqual([['\r\u001b[2K\u001b[1A\r\u001b[2K'], ['answer']]);
  expect(vi.getTimerCount()).toBe(0);
});

it('never renders tool names, payloads or failed mutations as successful work', () => {
  const completed = new CompletedActivity();
  completed.add(summarizeToolResult('private\n\u001b[2J', { error: 'secret' }));
  completed.add(summarizeToolResult('edit_file', 'Error: stale edit'));
  completed.add(summarizeToolResult('write_file', { ok: false, filePath: 'secret' }));
  expect(completed.format(100).replace(/\u001b\[\d+m/gu, '')).toBe('✗ 1 tool failed · ✗ 1 edit failed · ✗ 1 file write failed');
});

it('reports passing tests only for a confirmed Node test run, never from stdout alone', () => {
  const passed = { exit_code: 0, stdout: '# tests 3\n# pass 3\n# fail 0\n' };
  const run = (result, command = 'node', parameters = ['--test']) => {
    const completed = new CompletedActivity();
    completed.add(summarizeToolResult('shell_cmd', result, 0, JSON.stringify({ command, parameters })));
    return completed.format(80).replace(/\u001b\[\d+m/gu, '');
  };
  expect(run(passed)).toBe('✓ Tests passed');
  expect(run({ ...passed, stdout: 'ℹ pass 3\nℹ fail 0\n' })).toBe('✓ Tests passed');
  expect(run(passed, '/bin/node')).toBe('✓ Tests passed');
  expect(run(passed, 'echo')).toBe('✓ 1 command succeeded');
  expect(run(passed, 'node', ['-e', 'console.log("tests")'])).toBe('✓ 1 command succeeded');
  expect(run({ ...passed, stdout: '# pass 0\n# fail 0' })).toBe('✓ 1 command succeeded');
  expect(run({ ...passed, truncated: true })).toBe('✓ 1 command succeeded');
  for (const flags of [{ exit_code: 1 }, { aborted: true }, { timed_out: true }, { status: 'failed' }]) {
    expect(run({ ...passed, ...flags })).toBe('✗ 1 command failed');
  }
});
