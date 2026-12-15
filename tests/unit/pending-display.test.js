/** Exercise the terminal row with deterministic elapsed time and a resizable sink. */
import { afterEach, expect, it, vi } from 'vitest';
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
