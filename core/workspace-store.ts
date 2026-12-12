// @ts-check
/**
 * Agent CLI Workspace Store
 *
 * Purpose:
 * - Bootstrap the flat `.agent-cli` storage layout for the local CLI.
 *
 * Key features:
 * - Creates `.agent-cli/chats` and `.agent-cli/skills`.
 */
import { promises as fs } from 'node:fs';

import {
  CHATS_ROOT,
  STORAGE_ROOT,
  SKILLS_ROOT,
  WORKSPACE_ROOT,
} from './paths.js';

export async function ensureWorkspaceStorage() {
  await Promise.all([
    fs.mkdir(CHATS_ROOT, { recursive: true }),
    fs.mkdir(SKILLS_ROOT, { recursive: true }),
  ]);

  return {
    workspaceRoot: WORKSPACE_ROOT,
    storageRoot: STORAGE_ROOT,
    chatsRoot: CHATS_ROOT,
    skillsRoot: SKILLS_ROOT,
  };
}
