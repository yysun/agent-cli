/** Bound only the model's view. Preserve original messages for approvals, recovery and chat storage. */
import type { LLMChatMessage } from 'llm-runtime';

export const DEFAULT_CONTEXT_BUDGET = 32_000;
export class ContextBudgetError extends Error {}

const omitted = '\n[Earlier conversation omitted to fit the context budget. Recheck missing details before acting.]';
const excerpt = '\n[Tool output compacted. Middle omitted.]\n';
const size = (message: LLMChatMessage) => Buffer.byteLength(JSON.stringify(message)) + 1;

// Count escaped JSON bytes, including the separator. Keep both the command status and the end of a log.
function shorten(message: LLMChatMessage, target: number): LLMChatMessage {
  const { content } = message;
  let low = 0;
  let high = Math.min(content.length, target);
  const preview = (length: number) => {
    const head = content.slice(0, Math.ceil(length / 2)).replace(/[\uD800-\uDBFF]$/, '');
    const tail = content.slice(content.length - Math.floor(length / 2)).replace(/^[\uDC00-\uDFFF]/, '');
    return { ...message, content: head + excerpt + tail };
  };
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (size(preview(mid)) <= target) low = mid;
    else high = mid - 1;
  }
  return preview(low);
}

/** Estimate one token per three bytes of the message array, before provider-specific overhead. */
export function prepareContext(messages: LLMChatMessage[], budget = DEFAULT_CONTEXT_BUDGET): LLMChatMessage[] {
  const limit = budget * 3;
  const sizes = messages.map(size);
  // One byte for each separator is already counted. The other byte accounts for the array brackets.
  let total = sizes.reduce((sum, bytes) => sum + bytes, 1);
  if (total <= limit) return messages;

  const view = messages.slice();
  let current = -1;
  let latestBatch = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') {
      current = i;
      break;
    }
    if (latestBatch < 0 && messages[i].tool_calls?.length) latestBatch = i;
  }
  const removable: number[][] = [];
  const latestResults: number[] = [];
  let group: number[] = [];
  let human = false;
  let newest = false;

  function trim(index: number, floor: number) {
    if (total <= limit || sizes[index] <= floor) return;
    const shorter = shorten(view[index], Math.max(floor, sizes[index] - (total - limit)));
    const bytes = size(shorter);
    if (bytes >= sizes[index]) return;
    total -= sizes[index] - bytes;
    sizes[index] = bytes;
    view[index] = shorter;
  }

  // Earlier user turns are indivisible. Within this turn an assistant and its tool results form one group.
  for (const [i, message] of messages.entries()) {
    if (message.role === 'system' || i === current) continue;
    if (message.role !== 'tool') {
      newest = i === latestBatch && i > current;
      human = message.tool_calls?.some(c => c.function.name === 'ask_user_input') ?? false;
      if (i > current || message.role === 'user' || !group.length) {
        group = [];
        if (!newest && !(human && i > current)) removable.push(group);
      }
    } else if (!human) {
      if (newest) latestResults.push(i);
      else trim(i, 1024);
    }
    group.push(i);
  }

  // Prevent a single large read from displacing all previous work.
  for (const i of latestResults) trim(i, Math.floor(limit / 2));
  if (total <= limit) return view;

  if (removable.length) {
    const system = view.findIndex(m => m.role === 'system');
    if (system >= 0) {
      view[system] = { ...view[system], content: view[system].content + omitted };
      total += size(view[system]) - sizes[system];
    }
    for (const indices of removable) {
      for (const i of indices) {
        total -= sizes[i];
        delete view[i];
      }
      if (total <= limit) break;
    }
  }
  for (const i of latestResults) trim(i, 0);
  if (total > limit) {
    throw new ContextBudgetError(`Required messages exceed the context budget of ${budget} estimated tokens. Increase --context-budget or shorten the request.`);
  }
  return view.filter(Boolean);
}
