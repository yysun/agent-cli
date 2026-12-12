// @ts-check
/**
 * Agent CLI Path Constants
 *
 * Purpose:
 * - Centralize workspace-local filesystem paths used by the CLI and store.
 *
 * Key features:
 * - Resolves workspace-local resources from an explicit workspace root, otherwise cwd.
 * - Resolves workspace storage and opt-in user skills under `.agent-cli`.
 * - Validates chat ids so derived chat paths always stay inside `.agent-cli/chats`.
 */
import path from 'node:path';
import os from 'node:os';

function resolveWorkspaceRoot(workspaceRoot?: string): string {
  const configuredRoot = String(workspaceRoot ?? '').trim();

  return configuredRoot
    ? path.resolve(configuredRoot)
    : process.cwd();
}

export let WORKSPACE_ROOT = '';
export let REPO_ROOT = '';
export let SYSTEM_PROMPT_PATH = '';
export let USER_SKILLS_ROOT = '';
export let AGENTS_SKILLS_ROOT = '';
export let GLOBAL_SKILLS_ROOTS: string[] = [];
export let SKILLS_ROOT = '';
export let STORAGE_ROOT = '';
export let CHATS_ROOT = '';
export let CURRENT_CHAT_PATH = '';

export function configureWorkspaceRoot(workspaceRoot?: string): string {
  WORKSPACE_ROOT = resolveWorkspaceRoot(workspaceRoot);

  REPO_ROOT = WORKSPACE_ROOT;
  SYSTEM_PROMPT_PATH = path.join(WORKSPACE_ROOT, 'AGENTS.md');
  USER_SKILLS_ROOT = path.join(os.homedir(), '.agent-cli', 'skills');
  AGENTS_SKILLS_ROOT = path.join(os.homedir(), '.agents', 'skills');
  GLOBAL_SKILLS_ROOTS = [USER_SKILLS_ROOT, AGENTS_SKILLS_ROOT];
  STORAGE_ROOT = path.join(WORKSPACE_ROOT, '.agent-cli');
  SKILLS_ROOT = path.join(STORAGE_ROOT, 'skills');
  CHATS_ROOT = path.join(STORAGE_ROOT, 'chats');
  CURRENT_CHAT_PATH = path.join(CHATS_ROOT, 'current.json');

  return WORKSPACE_ROOT;
}

configureWorkspaceRoot();

/**
 * Chat ids name exactly one directory under the chats root. Anything that could
 * redirect a read, write, or removal outside that root is rejected before the
 * caller touches the filesystem.
 *
 * @param {unknown} chatId
 */
export function assertSafeChatId(chatId: unknown): string {
  const normalizedChatId = String(chatId ?? '').trim();

  if (!normalizedChatId) {
    throw new Error('Missing chat ID.');
  }

  if (
    normalizedChatId.includes('/')
    || normalizedChatId.includes('\\')
    || normalizedChatId.includes('\0')
    || normalizedChatId === '.'
    || normalizedChatId === '..'
  ) {
    throw new Error(`Invalid chat ID: ${normalizedChatId}`);
  }

  // Defense in depth: prove the derived path really is a direct child of the
  // chats root rather than trusting the character checks alone.
  const chatsRoot = path.resolve(CHATS_ROOT);
  const relativePath = path.relative(chatsRoot, path.resolve(chatsRoot, normalizedChatId));
  const relativeSegments = relativePath ? relativePath.split(path.sep) : [];

  if (relativeSegments.length !== 1 || relativeSegments[0] !== normalizedChatId) {
    throw new Error(`Invalid chat ID: ${normalizedChatId}`);
  }

  return normalizedChatId;
}

/** @param {unknown} chatId */
export function isSafeChatId(chatId: unknown): boolean {
  try {
    assertSafeChatId(chatId);
    return true;
  } catch {
    return false;
  }
}

/** @param {string} chatId */
export function buildChatDirectoryPath(chatId) {
  return path.join(CHATS_ROOT, assertSafeChatId(chatId));
}

/** @param {string} chatId */
export function buildChatMetadataPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), 'chat.json');
}

/** @param {string} chatId */
export function buildChatMessagesPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), 'messages.jsonl');
}

/** @param {string} chatId */
export function buildChatSummaryPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), 'summary.md');
}

/** @param {string} chatId */
export function buildChatEventsPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), 'events.jsonl');
}
