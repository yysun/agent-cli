/** Exercise model input independently of provider framing and chat persistence. */
import { expect, it } from 'vitest';
import { ContextBudgetError, DEFAULT_CONTEXT_BUDGET, prepareContext } from '../../core/context-budget.js';

const bytes = messages => Buffer.byteLength(JSON.stringify(messages));
const system = { role: 'system', content: 'Do not edit tests' };
const user = { role: 'user', content: 'Resolve the failure' };
const batch = (ids, content, name = 'shell_cmd') => [
  { role: 'assistant', content: '', tool_calls: ids.map(id => ({
    id, type: 'function', function: { name, arguments: '{}' },
  })) },
  ...ids.map(id => ({ role: 'tool', tool_call_id: id, content })),
];

it('keeps an exact fit unchanged, including escaped and multibyte characters', () => {
  const messages = [system, user, ...batch(['a'], '🍎"\n'.repeat(500))];
  expect(prepareContext(messages, Math.ceil(bytes(messages) / 3))).toEqual(messages);
});

it('clips a large read at Unicode boundaries and keeps protected instructions and answers', () => {
  const answer = batch(['answer'], 'use the second option', 'ask_user_input');
  const recovery = { role: 'system', content: 'Try again' };
  const messages = [system, user, ...answer, ...batch(['a'], 'start' + '🍎"\n'.repeat(9000) + 'end'), recovery];
  const original = structuredClone(messages);
  const view = prepareContext(messages, 500);
  expect(bytes(view)).toBeLessThanOrEqual(1500);
  expect(view.slice(0, 4)).toEqual([system, user, ...answer]);
  expect(view.at(-1)).toEqual(recovery);
  expect(view.at(-2).content).toMatch(/^start[\s\S]*compacted[\s\S]*end$/);
  expect(view.at(-2).content.isWellFormed()).toBe(true);
  expect(messages).toEqual(original);
});

it('omits whole past turns and keeps the latest batch together over 50 tool rounds', () => {
  const messages = [system, { role: 'user', content: 'old' }, { role: 'assistant', content: 'old answer' }, user];
  for (let n = 1; n <= 50; n++) {
    messages.push(...batch([n + 'a', n + 'b'], 'status: success\n' + 'log'.repeat(2000) + 'end' + n));
    const view = prepareContext(messages);
    expect(bytes(view)).toBeLessThanOrEqual(DEFAULT_CONTEXT_BUDGET * 3);
    const calls = view.flatMap(m => m.tool_calls?.map(c => c.id) ?? []);
    expect(view.filter(m => m.role === 'tool').map(m => m.tool_call_id)).toEqual(calls);
    expect(calls.slice(-2)).toEqual([n + 'a', n + 'b']);
    expect(view.at(-1).content).toContain('end' + n);
  }
  const view = prepareContext(messages);
  expect(view[0].content).toContain('Earlier conversation omitted');
  expect(view[1]).toEqual(user);
  expect(bytes(view)).toBeLessThan(bytes(messages) / 5);
});

it('keeps recent small evidence exact while dropping older whole turns', () => {
  const latest = batch(['a', 'b'], 'success');
  const old = [{ role: 'user', content: 'past' }, { role: 'assistant', content: 'big'.repeat(900) }];
  const view = prepareContext([system, ...old, user, ...latest], 250);
  expect(view.slice(1)).toEqual([user, ...latest]);
  expect(view[0].content).toContain(system.content);
});

it('refuses to remove required inputs, answers or the arguments of the last action', () => {
  const large = 'input'.repeat(500);
  const action = batch(['a'], 'ok');
  action[0].tool_calls[0].function.arguments = JSON.stringify({ content: large });
  for (const messages of [
    [{ ...system, content: large }, user],
    [system, { ...user, content: large }],
    [system, user, ...batch(['answer'], large, 'ask_user_input'), ...batch(['last'], 'ok')],
    [system, user, ...action],
  ]) expect(() => prepareContext(messages, 300)).toThrow(ContextBudgetError);
});
