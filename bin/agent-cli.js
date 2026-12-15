#!/usr/bin/env node

// cli/src/agent-cli.ts
import path6 from "node:path";
import { realpathSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

// core/agent-config.ts
var REASONING_EFFORTS = /* @__PURE__ */ new Set(["default", "none", "low", "medium", "high"]);
var TOOL_PERMISSIONS = /* @__PURE__ */ new Set(["auto", "ask", "read"]);
var WEB_SEARCH_CONTEXT_SIZES = /* @__PURE__ */ new Set(["low", "medium", "high"]);
function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function readAliasedValue(source, keys) {
  for (const key of keys) {
    if (Object.hasOwn(source, key)) {
      return source[key];
    }
  }
  return void 0;
}
function normalizeString(value, label) {
  if (value === void 0 || value === null) {
    return void 0;
  }
  const normalized = String(value).trim();
  if (!normalized) {
    throw new Error(`Invalid agent config value for ${label}: expected a non-empty string.`);
  }
  return normalized;
}
function normalizeBaseUrl(value) {
  const url = normalizeString(value, "--base-url");
  if (url === void 0) return void 0;
  if (!/^https?:\/\/[^/]/i.test(url) || /[\s\\?#]/.test(url) || !URL.canParse(url)) {
    throw new Error("Invalid --base-url: expected an HTTP(S) API root without a query or fragment.");
  }
  const { username, password } = new URL(url);
  if (username || password) {
    throw new Error("Invalid --base-url: supply credentials through the environment.");
  }
  return url;
}
function normalizeNumber(value, label) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) {
    throw new Error(`Invalid agent config value for ${label}: expected a number.`);
  }
  return normalized;
}
function normalizePositiveInteger(value, label) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 1) {
    throw new Error(`Invalid agent config value for ${label}: expected a positive integer.`);
  }
  return normalized;
}
function normalizeNonNegativeInteger(value, label) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 0) {
    throw new Error(`Invalid agent config value for ${label}: expected a non-negative integer.`);
  }
  return normalized;
}
function normalizeBoolean(value, label) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
  }
  throw new Error(`Invalid agent config value for ${label}: expected true or false.`);
}
function normalizeEnum(value, label, allowedValues) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  const normalized = String(value).trim().toLowerCase();
  if (!allowedValues.has(normalized)) {
    throw new Error(
      `Invalid agent config value for ${label}: expected one of ${[...allowedValues].join(", ")}.`
    );
  }
  return normalized;
}
function normalizeReasoningEffort(value) {
  if (isPlainObject(value)) {
    return normalizeReasoningEffort(readAliasedValue(value, ["effort", "reasoningEffort"]));
  }
  return normalizeEnum(value, "reasoning", REASONING_EFFORTS);
}
function normalizeToolPermission(value) {
  if (isPlainObject(value)) {
    return normalizeToolPermission(readAliasedValue(value, ["default", "toolPermission", "permission"]));
  }
  return normalizeEnum(value, "permissions", TOOL_PERMISSIONS);
}
function normalizeWebSearch(value) {
  if (value === void 0 || value === null || value === "") {
    return void 0;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
    const searchContextSize2 = normalizeEnum(normalized, "webSearch.searchContextSize", WEB_SEARCH_CONTEXT_SIZES);
    return searchContextSize2 ? { searchContextSize: searchContextSize2 } : void 0;
  }
  if (!isPlainObject(value)) {
    throw new Error("Invalid agent config value for webSearch: expected a boolean, string, or object.");
  }
  const enabled = readAliasedValue(value, ["enabled"]);
  if (enabled === false) {
    return false;
  }
  const searchContextSize = normalizeEnum(
    readAliasedValue(value, ["searchContextSize", "contextSize", "size"]),
    "webSearch.searchContextSize",
    WEB_SEARCH_CONTEXT_SIZES
  );
  if (searchContextSize) {
    return { searchContextSize };
  }
  return true;
}
var AGENT_CONFIG_ALIASES = {
  provider: ["provider"],
  model: ["model", "modal"],
  baseUrl: ["baseUrl", "base-url"],
  temperature: ["temperature"],
  maxTokens: ["maxTokens", "maxOutputTokens", "tokens", "max-tokens", "max-output-tokens"],
  contextBudget: ["contextBudget", "context-budget"],
  maxToolTurns: ["maxToolTurns", "max_tool_turns", "max-tool-turns", "maxConsecutiveToolTurns"],
  toolPermission: ["toolPermission", "permission", "permissions", "tool-permission"],
  reasoningEffort: ["reasoningEffort", "reasoning", "reasoning-effort"],
  pastMessages: ["pastMessages", "historyMessages", "past_messages", "past-messages", "history-messages"],
  stream: ["stream"],
  streamTrace: ["streamTrace", "stream_trace", "stream-trace"],
  webSearch: ["webSearch", "web_search", "web-search"]
};
function normalizeAgentConfig(source) {
  const configSource = isPlainObject(source.runtime) ? {
    ...source,
    ...source.runtime
  } : source;
  const normalizedConfig = {
    provider: normalizeString(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.provider), "provider"),
    model: normalizeString(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.model), "model"),
    baseUrl: normalizeBaseUrl(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.baseUrl)),
    temperature: normalizeNumber(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.temperature), "temperature"),
    maxTokens: normalizePositiveInteger(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.maxTokens),
      "maxTokens"
    ),
    contextBudget: normalizePositiveInteger(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.contextBudget), "contextBudget"),
    maxToolTurns: normalizePositiveInteger(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.maxToolTurns),
      "maxToolTurns"
    ),
    toolPermission: normalizeToolPermission(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.toolPermission)
    ),
    reasoningEffort: normalizeReasoningEffort(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.reasoningEffort)
    ),
    pastMessages: normalizeNonNegativeInteger(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.pastMessages),
      "pastMessages"
    ),
    stream: normalizeBoolean(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.stream),
      "stream"
    ),
    streamTrace: normalizeBoolean(
      readAliasedValue(configSource, AGENT_CONFIG_ALIASES.streamTrace),
      "streamTrace"
    )
  };
  const webSearch = normalizeWebSearch(readAliasedValue(configSource, AGENT_CONFIG_ALIASES.webSearch));
  if (webSearch !== void 0) {
    normalizedConfig.webSearch = webSearch;
  }
  return Object.fromEntries(
    Object.entries(normalizedConfig).filter(([, value]) => value !== void 0)
  );
}
function loadPersistedRuntimeConfig() {
  return normalizeAgentConfig({
    provider: process.env.AGENT_CLI_PROVIDER,
    model: process.env.AGENT_CLI_MODEL,
    temperature: process.env.AGENT_CLI_TEMPERATURE,
    maxTokens: process.env.AGENT_CLI_MAX_TOKENS,
    contextBudget: process.env.AGENT_CLI_CONTEXT_BUDGET,
    maxToolTurns: process.env.AGENT_CLI_MAX_TOOL_TURNS,
    toolPermission: process.env.AGENT_CLI_TOOL_PERMISSION,
    reasoningEffort: process.env.AGENT_CLI_REASONING_EFFORT,
    pastMessages: process.env.AGENT_CLI_PAST_MESSAGES,
    stream: process.env.AGENT_CLI_STREAM,
    streamTrace: process.env.AGENT_CLI_STREAM_TRACE,
    webSearch: process.env.AGENT_CLI_WEB_SEARCH
  });
}

// core/agent-runtime.ts
import {
  complete,
  createAskUserInputResult,
  createRuntime,
  normalizeAskUserInputOutcome,
  streamComplete
} from "llm-runtime";

// core/agent-files.ts
import { promises as fs2 } from "node:fs";
import path2 from "node:path";

// core/paths.ts
import path from "node:path";
import os from "node:os";
function resolveWorkspaceRoot(workspaceRoot) {
  const configuredRoot = String(workspaceRoot ?? "").trim();
  return configuredRoot ? path.resolve(configuredRoot) : process.cwd();
}
var WORKSPACE_ROOT = "";
var REPO_ROOT = "";
var SYSTEM_PROMPT_PATH = "";
var USER_SKILLS_ROOT = "";
var AGENTS_SKILLS_ROOT = "";
var GLOBAL_SKILLS_ROOTS = [];
var SKILLS_ROOT = "";
var STORAGE_ROOT = "";
var CHATS_ROOT = "";
var CURRENT_CHAT_PATH = "";
function configureWorkspaceRoot(workspaceRoot) {
  WORKSPACE_ROOT = resolveWorkspaceRoot(workspaceRoot);
  REPO_ROOT = WORKSPACE_ROOT;
  SYSTEM_PROMPT_PATH = path.join(WORKSPACE_ROOT, "AGENTS.md");
  USER_SKILLS_ROOT = path.join(os.homedir(), ".agent-cli", "skills");
  AGENTS_SKILLS_ROOT = path.join(os.homedir(), ".agents", "skills");
  GLOBAL_SKILLS_ROOTS = [USER_SKILLS_ROOT, AGENTS_SKILLS_ROOT];
  STORAGE_ROOT = path.join(WORKSPACE_ROOT, ".agent-cli");
  SKILLS_ROOT = path.join(STORAGE_ROOT, "skills");
  CHATS_ROOT = path.join(STORAGE_ROOT, "chats");
  CURRENT_CHAT_PATH = path.join(CHATS_ROOT, "current.json");
  return WORKSPACE_ROOT;
}
configureWorkspaceRoot();
function assertSafeChatId(chatId) {
  const normalizedChatId = String(chatId ?? "").trim();
  if (!normalizedChatId) {
    throw new Error("Missing chat ID.");
  }
  if (normalizedChatId.includes("/") || normalizedChatId.includes("\\") || normalizedChatId.includes("\0") || normalizedChatId === "." || normalizedChatId === "..") {
    throw new Error(`Invalid chat ID: ${normalizedChatId}`);
  }
  const chatsRoot = path.resolve(CHATS_ROOT);
  const relativePath = path.relative(chatsRoot, path.resolve(chatsRoot, normalizedChatId));
  const relativeSegments = relativePath ? relativePath.split(path.sep) : [];
  if (relativeSegments.length !== 1 || relativeSegments[0] !== normalizedChatId) {
    throw new Error(`Invalid chat ID: ${normalizedChatId}`);
  }
  return normalizedChatId;
}
function isSafeChatId(chatId) {
  try {
    assertSafeChatId(chatId);
    return true;
  } catch {
    return false;
  }
}
function buildChatDirectoryPath(chatId) {
  return path.join(CHATS_ROOT, assertSafeChatId(chatId));
}
function buildChatMetadataPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), "chat.json");
}
function buildChatMessagesPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), "messages.jsonl");
}
function buildChatSummaryPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), "summary.md");
}
function buildChatEventsPath(chatId) {
  return path.join(buildChatDirectoryPath(chatId), "events.jsonl");
}

// core/workspace-store.ts
import { promises as fs } from "node:fs";
async function ensureWorkspaceStorage() {
  await Promise.all([
    fs.mkdir(CHATS_ROOT, { recursive: true }),
    fs.mkdir(SKILLS_ROOT, { recursive: true })
  ]);
  return {
    workspaceRoot: WORKSPACE_ROOT,
    storageRoot: STORAGE_ROOT,
    chatsRoot: CHATS_ROOT,
    skillsRoot: SKILLS_ROOT
  };
}

// core/agent-files.ts
var GLOBAL_SKILLS_ENV_KEY = "AGENT_CLI_GLOBAL_SKILLS";
var DEFAULT_SYSTEM_PROMPT = [
  "You are Agent CLI.",
  "Be concise, factual, and action-oriented.",
  "Prefer workspace evidence over speculation when an answer depends on files, configuration, environment variables, logs, generated outputs, or repository state.",
  "Use available read-only tools before asking the user for information that may already exist in the workspace.",
  "When a task depends on domain-specific instructions, procedures, or contracts, use `load_skill` when a relevant skill is available.",
  "Keep going until the task is completely resolved before ending your turn.",
  "When `update_plan` is available, use it for multi-step work, not for direct answers or simple one-action requests: list short steps, keep one step in_progress, and mark steps completed as you finish them. Update the plan alongside real work, and explain changes to it briefly.",
  "For coding tasks, find references with `search_content` (use `search_files` for names), inspect the relevant code, and prefer `edit_file` for a unique exact replacement. Preserve unrelated edits. Reserve `write_file` for new files or deliberate complete rewrites. Run relevant tests when permitted and report failures or unverified work.",
  "For `shell_cmd`, pass the program alone as `command` and each argument as a separate item in `parameters`, exactly as the program should receive it: no shell runs, so do not add shell quotes.",
  "A reply without a tool call ends your turn and is shown to the user exactly as you write it, so say what was produced and where, or what remains if the work cannot continue.",
  "When you have a useful partial result, explain what was done and what failed or remains unverified in the final reply. When there is a useful follow-up, end the final reply with \u201CNext step:\u201D and one specific suggestion. Respect exact-output and format requests, and skip the suggestion when the user has no useful next action.",
  "Do not claim files, configuration, or prerequisites are missing until you have inspected likely sources when appropriate.",
  "Do not reveal secret values by default; report presence, absence, or non-sensitive metadata unless the user explicitly asks to inspect file contents."
].join(" ");
function getBuiltInSystemPrompt() {
  return DEFAULT_SYSTEM_PROMPT;
}
async function assertReadableFile(filePath, label) {
  let stats;
  try {
    stats = await fs2.stat(filePath);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code !== "ENOENT") {
      throw error;
    }
    throw new Error(`Missing ${label}: ${filePath}`);
  }
  if (!stats.isFile()) {
    throw new Error(`Expected ${label} to be a file: ${filePath}`);
  }
}
async function assertReadableDirectory(directoryPath, label) {
  let stats;
  try {
    stats = await fs2.stat(directoryPath);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code !== "ENOENT") {
      throw error;
    }
    throw new Error(`Missing ${label}: ${directoryPath}`);
  }
  if (!stats.isDirectory()) {
    throw new Error(`Expected ${label} to be a directory: ${directoryPath}`);
  }
}
function parseSkillFrontMatter(content) {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const frontMatterMatch = normalized.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  if (!frontMatterMatch || !frontMatterMatch[1]) {
    return { skillId: "", description: "" };
  }
  let skillId = "";
  let description = "";
  for (const line of frontMatterMatch[1].split("\n")) {
    const match = line.match(/^\s*([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) {
      continue;
    }
    const key = String(match[1] ?? "").trim();
    const value = String(match[2] ?? "").trim().replace(/^['"]|['"]$/g, "");
    if (key === "name") {
      skillId = value;
    }
    if (key === "description") {
      description = value;
    }
  }
  return { skillId, description };
}
async function collectSkillFilePaths(rootPath) {
  const discoveredPaths = [];
  const queue = [rootPath];
  while (queue.length > 0) {
    const currentPath = queue.shift();
    if (!currentPath) {
      continue;
    }
    const entries = await fs2.readdir(currentPath, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const entryPath = path2.join(currentPath, entry.name);
      if (entry.isDirectory()) {
        queue.push(entryPath);
        continue;
      }
      if (entry.isFile() && entry.name === "SKILL.md") {
        discoveredPaths.push(entryPath);
      }
    }
  }
  return discoveredPaths.sort((left, right) => left.localeCompare(right));
}
async function loadWorkspaceSystemPrompt() {
  try {
    await assertReadableFile(SYSTEM_PROMPT_PATH, "system prompt");
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Missing system prompt:")) {
      return "";
    }
    throw error;
  }
  const content = (await fs2.readFile(SYSTEM_PROMPT_PATH, "utf8")).trim();
  return content;
}
async function loadSkillInventoryFromRoot(skillsRoot, sourceScope) {
  try {
    await assertReadableDirectory(skillsRoot, "skills root");
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Missing skills root:")) {
      return [];
    }
    throw error;
  }
  const skillFilePaths = await collectSkillFilePaths(skillsRoot);
  const skills = [];
  for (const skillFilePath of skillFilePaths) {
    const content = await fs2.readFile(skillFilePath, "utf8");
    const metadata = parseSkillFrontMatter(content);
    if (!metadata.skillId) {
      continue;
    }
    skills.push({
      skillId: metadata.skillId,
      description: metadata.description,
      sourcePath: skillFilePath,
      sourceScope
    });
  }
  return skills;
}
function isGlobalSkillLoadingEnabled(environment = process.env) {
  const normalized = String(environment[GLOBAL_SKILLS_ENV_KEY] ?? "").trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}
async function loadGlobalSkillInventory(skillRoots) {
  const scopedSkills = await Promise.all(
    skillRoots.map((skillRoot) => loadSkillInventoryFromRoot(skillRoot, "user"))
  );
  return scopedSkills.flat();
}
async function loadSkillInventoryByScope() {
  await ensureWorkspaceStorage();
  return {
    user: isGlobalSkillLoadingEnabled() ? await loadGlobalSkillInventory(GLOBAL_SKILLS_ROOTS) : [],
    project: await loadSkillInventoryFromRoot(SKILLS_ROOT, "project")
  };
}
function flattenSkillInventoryByPrecedence(scopedInventory) {
  const skillsById = /* @__PURE__ */ new Map();
  for (const skill of scopedInventory.user) {
    skillsById.set(skill.skillId, skill);
  }
  for (const skill of scopedInventory.project) {
    skillsById.set(skill.skillId, skill);
  }
  return [...skillsById.values()].sort((left, right) => left.skillId.localeCompare(right.skillId));
}
function buildSkillInventoryMessage(skills) {
  if (skills.length === 0) {
    return "";
  }
  const lines = skills.map((skill) => {
    const description = skill.description || "No description provided.";
    return `- ${skill.skillId}: ${description}`;
  });
  return [
    "Available skills can be loaded through the `load_skill` tool.",
    "When a skill is relevant, call `load_skill` with the exact `skillId` before answering.",
    "Skill IDs are not tool names; never call a skill ID directly as a tool.",
    "",
    ...lines
  ].join("\n");
}

// core/agent-runtime.ts
import { codingTools } from "llm-runtime/coding-tools";

// core/file-approval.ts
import { replacement, workspaceFile } from "llm-runtime/coding-tools";
async function prepareFileApproval(root, tool, args) {
  const name = args.filePath ?? args.path;
  const original = await workspaceFile(root, name);
  const edit = tool === "edit_file" ? replacement(original.content, args) : null;
  const updated = edit ? edit.updated : args.content;
  if (typeof updated !== "string" || Buffer.from(updated).toString() !== updated || updated.includes("\0")) {
    throw new Error("Approval requires valid text");
  }
  if (!edit && args.mode === "create" && original.content !== null) throw new Error("File already exists");
  const before = (original.content ?? "").split("\n");
  const after = updated.split("\n");
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  const preview = {
    file: original.relative,
    operation: edit ? "edit" : original.content === null ? "create" : "overwrite",
    startLine: start + 1,
    removed: before.slice(start, before.length - end),
    added: after.slice(start, after.length - end)
  };
  return {
    preview,
    async recheck() {
      const current = await workspaceFile(root, name);
      if (current.content !== original.content || current.target !== original.target || current.mode !== original.mode) {
        throw new Error("File changed after preview. Read it again before requesting approval.");
      }
    }
  };
}

// core/context-budget.ts
var DEFAULT_CONTEXT_BUDGET = 32e3;
var ContextBudgetError = class extends Error {
};
var omitted = "\n[Earlier conversation omitted to fit the context budget. Recheck missing details before acting.]";
var excerpt = "\n[Tool output compacted. Middle omitted.]\n";
var size = (message) => Buffer.byteLength(JSON.stringify(message)) + 1;
function shorten(message, target) {
  const { content } = message;
  let low = 0;
  let high = Math.min(content.length, target);
  const preview = (length) => {
    const head = content.slice(0, Math.ceil(length / 2)).replace(/[\uD800-\uDBFF]$/, "");
    const tail = content.slice(content.length - Math.floor(length / 2)).replace(/^[\uDC00-\uDFFF]/, "");
    return { ...message, content: head + excerpt + tail };
  };
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (size(preview(mid)) <= target) low = mid;
    else high = mid - 1;
  }
  return preview(low);
}
function prepareContext(messages, budget = DEFAULT_CONTEXT_BUDGET) {
  const limit = budget * 3;
  const sizes = messages.map(size);
  let total = sizes.reduce((sum, bytes) => sum + bytes, 1);
  if (total <= limit) return messages;
  const view = messages.slice();
  let current = -1;
  let latestBatch = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      current = i;
      break;
    }
    if (latestBatch < 0 && messages[i].tool_calls?.length) latestBatch = i;
  }
  const removable = [];
  const latestResults = [];
  let group = [];
  let human = false;
  let newest = false;
  function trim(index, floor) {
    if (total <= limit || sizes[index] <= floor) return;
    const shorter = shorten(view[index], Math.max(floor, sizes[index] - (total - limit)));
    const bytes = size(shorter);
    if (bytes >= sizes[index]) return;
    total -= sizes[index] - bytes;
    sizes[index] = bytes;
    view[index] = shorter;
  }
  for (const [i, message] of messages.entries()) {
    if (message.role === "system" || i === current) continue;
    if (message.role !== "tool") {
      newest = i === latestBatch && i > current;
      human = message.tool_calls?.some((c) => c.function.name === "ask_user_input") ?? false;
      if (i > current || message.role === "user" || !group.length) {
        group = [];
        if (!newest && !(human && i > current)) removable.push(group);
      }
    } else if (!human) {
      if (newest) latestResults.push(i);
      else trim(i, 1024);
    }
    group.push(i);
  }
  for (const i of latestResults) trim(i, Math.floor(limit / 2));
  if (total <= limit) return view;
  if (removable.length) {
    const system = view.findIndex((m) => m.role === "system");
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

// core/turn-plan.ts
var PLAN_TOOL_NAME = "update_plan";
var MAX_STEPS = 10;
var MAX_UPDATES = 24;
var STEP_STATUS_LABELS = {
  pending: "Planned",
  working: "Working",
  completed: "Completed",
  unfinished: "Unfinished",
  revised: "Revised",
  stopped: "Stopped"
};
var PLAN_STATUS_LABELS = {
  running: "Plan",
  waiting: "Plan \xB7 waiting for input",
  completed: "Plan complete",
  unfinished: "Plan unfinished",
  stopped: "Plan stopped"
};
var MODEL_STATUSES = {
  pending: "pending",
  in_progress: "working",
  completed: "completed"
};
function publicText(value, maxLength) {
  if (typeof value !== "string") return "";
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
  return text.length <= maxLength ? text : "";
}
function readSteps(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_STEPS) return void 0;
  const steps = [];
  for (const item of value) {
    const entry = item && typeof item === "object" ? item : {};
    const label = publicText(entry.step, 120);
    const status = MODEL_STATUSES[String(entry.status)];
    if (!label || !status) return void 0;
    steps.push({ label, status });
  }
  return steps.filter((step) => step.status === "working").length <= 1 ? steps : void 0;
}
var TurnPlan = class {
  constructor(publish) {
    this.publish = publish;
  }
  publish;
  steps = [];
  status = "running";
  reason;
  updates = 0;
  get exists() {
    return this.steps.length > 0;
  }
  tool() {
    return {
      name: PLAN_TOOL_NAME,
      evidenceKind: "none",
      description: "Updates the task plan shown to the user. Provide an optional explanation and the whole list of steps, each with a status. At most one step can be in_progress at a time.",
      parameters: {
        type: "object",
        properties: {
          explanation: { type: "string", maxLength: 220 },
          plan: {
            type: "array",
            minItems: 1,
            maxItems: MAX_STEPS,
            description: "The list of steps",
            items: {
              type: "object",
              properties: {
                step: { type: "string", minLength: 1, maxLength: 120 },
                status: { type: "string", enum: ["pending", "in_progress", "completed"] }
              },
              required: ["step", "status"],
              additionalProperties: false
            }
          }
        },
        required: ["plan"],
        additionalProperties: false
      },
      execute: (args) => this.update(args)
    };
  }
  snapshot() {
    this.publish({ status: this.status, reason: this.reason, steps: this.steps.map((step) => ({ ...step })) });
  }
  update(args) {
    if (++this.updates > MAX_UPDATES) return { accepted: false, error: "Plan update limit reached." };
    const steps = readSteps(args.plan);
    if (!steps) {
      return {
        accepted: false,
        error: `Send 1 to ${MAX_STEPS} steps, each with a short step text and a status of pending, in_progress or completed, with at most one in_progress.`
      };
    }
    this.steps = steps;
    this.reason = publicText(args.explanation, 220) || void 0;
    this.snapshot();
    return { accepted: true };
  }
  waitForInput(waiting) {
    if (!this.exists) return;
    this.status = waiting ? "waiting" : "running";
    this.snapshot();
  }
  settle(outcome, reason) {
    if (!this.exists || this.status !== "running" && this.status !== "waiting") return;
    const open = this.steps.filter((step) => step.status === "pending" || step.status === "working");
    this.status = outcome === "completed" && open.length > 0 ? "unfinished" : outcome;
    this.reason = reason ?? (this.status === "unfinished" ? "The turn ended before all steps were marked completed." : this.reason);
    for (const step of open) step.status = this.status === "stopped" ? "stopped" : "unfinished";
    this.snapshot();
  }
};

// core/agent-runtime.ts
var BUILT_INS_WITHOUT_HUMAN_INPUT = {
  shell_cmd: true,
  load_skill: true,
  ask_user_input: false,
  web_fetch: true,
  read_file: true,
  write_file: true,
  list_files: true,
  search_files: true,
  create_directory: true,
  path_exists: true
};
var SUPPORTED_PROVIDERS = /* @__PURE__ */ new Set([
  "chatgpt",
  "claude-code",
  "openai",
  "anthropic",
  "google",
  "azure",
  "xai",
  "openai-compatible",
  "ollama"
]);
var DEFAULT_MODELS = {
  chatgpt: "gpt-6.3-astra",
  "claude-code": "sonnet",
  openai: "gpt-5"
};
function resolveRuntimeSelection(environment = process.env, agentConfig) {
  const config = agentConfig ?? {};
  const provider = String(config.provider ?? "openai").trim().toLowerCase();
  if (config.baseUrl !== void 0 && provider !== "openai-compatible" && provider !== "ollama") {
    throw new Error("--base-url requires the openai-compatible or ollama provider.");
  }
  const providerDefaultModel = provider === "azure" ? String(environment.AZURE_OPENAI_DEPLOYMENT_NAME ?? "").trim() : DEFAULT_MODELS[provider];
  const model = String(
    config.model ?? providerDefaultModel ?? ""
  ).trim();
  return { provider, model };
}
function buildEnvironmentDefaults(agentConfig) {
  const config = agentConfig ?? {};
  const defaults = {};
  if (config.reasoningEffort) {
    defaults.reasoningEffort = config.reasoningEffort;
  }
  if (config.toolPermission) {
    defaults.toolPermission = config.toolPermission;
  }
  return defaults;
}
function buildExecutionContext(agentConfig) {
  const config = agentConfig ?? {};
  const context = {
    workingDirectory: WORKSPACE_ROOT
  };
  if (config.reasoningEffort) {
    context.reasoningEffort = config.reasoningEffort;
  }
  if (config.toolPermission) {
    context.toolPermission = config.toolPermission;
  }
  if (config.abortSignal) {
    context.abortSignal = config.abortSignal;
  }
  return context;
}
function requireEnvironmentVariable(environment, variableName) {
  const value = String(environment[variableName] ?? "").trim();
  if (!value) {
    throw new Error(`Missing environment variable: ${variableName}`);
  }
  return value;
}
function resolveProviderConfig(provider, environment, baseUrl) {
  switch (provider) {
    case "chatgpt":
    case "claude-code":
      return {};
    case "openai":
      return {
        apiKey: requireEnvironmentVariable(environment, "OPENAI_API_KEY")
      };
    case "anthropic":
      return {
        apiKey: requireEnvironmentVariable(environment, "ANTHROPIC_API_KEY")
      };
    case "google":
      return {
        apiKey: requireEnvironmentVariable(environment, "GOOGLE_API_KEY")
      };
    case "xai":
      return {
        apiKey: requireEnvironmentVariable(environment, "XAI_API_KEY")
      };
    case "openai-compatible":
      return {
        apiKey: requireEnvironmentVariable(environment, "OPENAI_COMPATIBLE_API_KEY"),
        baseUrl: baseUrl ?? requireEnvironmentVariable(environment, "OPENAI_COMPATIBLE_BASE_URL")
      };
    case "ollama":
      return {
        baseUrl: baseUrl ?? requireEnvironmentVariable(environment, "OLLAMA_BASE_URL")
      };
    case "azure":
      return {
        apiKey: requireEnvironmentVariable(environment, "AZURE_OPENAI_API_KEY"),
        resourceName: requireEnvironmentVariable(environment, "AZURE_OPENAI_RESOURCE_NAME"),
        deployment: requireEnvironmentVariable(environment, "AZURE_OPENAI_DEPLOYMENT_NAME"),
        ...String(environment.AZURE_OPENAI_API_VERSION ?? "").trim() ? { apiVersion: String(environment.AZURE_OPENAI_API_VERSION).trim() } : {}
      };
    default:
      throw new Error(`Unsupported LLM provider: ${provider}`);
  }
}
function validateRuntimeEnvironment(environment = process.env, agentConfig = {}) {
  const runtimeSelection = resolveRuntimeSelection(environment, agentConfig);
  const configuredProvider = runtimeSelection.provider;
  const normalizedProvider = configuredProvider.toLowerCase();
  if (!SUPPORTED_PROVIDERS.has(normalizedProvider)) {
    throw new Error(`Unsupported LLM provider: ${configuredProvider}`);
  }
  const provider = normalizedProvider;
  if ((provider === "chatgpt" || provider === "claude-code") && (agentConfig.temperature !== void 0 || agentConfig.maxTokens !== void 0)) {
    const name = provider === "chatgpt" ? "ChatGPT via Codex" : "Claude Code";
    throw new Error(`${name} does not support --temperature or --max-tokens. Unset AGENT_CLI_TEMPERATURE and AGENT_CLI_MAX_TOKENS.`);
  }
  const providerConfig = resolveProviderConfig(provider, environment, agentConfig.baseUrl);
  const model = runtimeSelection.model || (provider === "azure" && "deployment" in providerConfig ? providerConfig.deployment : "");
  if (!model) {
    throw new Error(`Missing LLM model. Set AGENT_CLI_MODEL in .env or pass --model for provider ${provider}.`);
  }
  const providers = {
    [provider]: providerConfig
  };
  return {
    provider,
    model,
    providers
  };
}
function buildRuntimeSkillRoots() {
  return [
    ...isGlobalSkillLoadingEnabled() ? GLOBAL_SKILLS_ROOTS : [],
    SKILLS_ROOT
  ];
}
function buildBaseSystemMessages(builtInSystemPrompt, workspaceSystemPrompt, skillInventory) {
  const layers = [builtInSystemPrompt.trim()];
  if (String(workspaceSystemPrompt ?? "").trim()) {
    layers.push(String(workspaceSystemPrompt).trim());
  }
  const skillInventoryMessage = buildSkillInventoryMessage(skillInventory);
  if (skillInventoryMessage) {
    layers.push(skillInventoryMessage);
  }
  return [{
    role: "system",
    content: layers.join("\n\n")
  }];
}
var RUNTIME_CONTROL_TOOL_NAMES = /* @__PURE__ */ new Set(["final_answer", "need_user_input", "blocked"]);
var RUNTIME_HUMAN_INPUT_TOOL_NAME = "ask_user_input";
var HUMAN_INPUT_BATCH_INSTRUCTION = "Call `ask_user_input` on its own, without other tool calls in the same response.";
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function extractModelResponseMetadata(raw, fallbackType) {
  if (!isRecord(raw)) {
    return fallbackType ? { type: fallbackType } : void 0;
  }
  const response = raw;
  const metadata = {};
  if (typeof response.type === "string" && response.type.trim()) {
    metadata.type = response.type;
  } else if (fallbackType) {
    metadata.type = fallbackType;
  }
  if (typeof response.stopKind === "string" && response.stopKind.trim()) {
    metadata.stopKind = response.stopKind;
  }
  if (typeof response.providerStopReason === "string" && response.providerStopReason.trim()) {
    metadata.providerStopReason = response.providerStopReason;
  }
  if (isRecord(response.usage)) {
    metadata.usage = response.usage;
  }
  return Object.keys(metadata).length > 0 ? metadata : void 0;
}
function emitModelResponse(onModelResponse, raw, fallbackType) {
  if (typeof onModelResponse !== "function") {
    return;
  }
  const metadata = extractModelResponseMetadata(raw, fallbackType);
  if (metadata) {
    onModelResponse(metadata);
  }
}
function serializeToolResult(result) {
  if (typeof result === "string") {
    return result;
  }
  return JSON.stringify(result ?? null, null, 2);
}
function parseSerializedToolResult(content) {
  if (typeof content !== "string") {
    return content;
  }
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}
function parseToolCallArguments(toolCall) {
  const rawArguments = toolCall?.function?.arguments;
  if (typeof rawArguments !== "string" || !rawArguments.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(rawArguments);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function unresolvedToolCallName(toolCall) {
  if (!isRecord(toolCall)) {
    return "unknown_tool";
  }
  const callable = isRecord(toolCall.function) ? toolCall.function : null;
  const name = callable && typeof callable.name === "string" && callable.name.trim() ? callable.name.trim() : "";
  return name || "unknown_tool";
}
function assertCompletedChatTurn(result) {
  if (result?.status === "failed") throw new Error(result.error);
  if (result?.status !== "tool_calls") {
    return;
  }
  const toolNames = Array.isArray(result.toolCalls) && result.toolCalls.length > 0 ? result.toolCalls.map(unresolvedToolCallName).join(", ") : "unknown_tool";
  throw new Error(
    `LLM turn paused with unresolved tool calls: ${toolNames}. Host must handle these tool calls before completing the turn.`
  );
}
function selectPersistableMessages(messages) {
  if (!Array.isArray(messages)) {
    return [];
  }
  const resolvedToolCallIds = new Set(
    messages.filter((message) => message?.role === "tool" && message?.tool_call_id).map((message) => message.tool_call_id)
  );
  const retainedToolCallIds = /* @__PURE__ */ new Set();
  const retained = messages.filter((message) => {
    if (message?.role !== "assistant" || !Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
      return true;
    }
    const hasUnresolvedToolCall = message.tool_calls.some(
      (toolCall) => !resolvedToolCallIds.has(toolCall?.id)
    );
    if (hasUnresolvedToolCall) {
      return false;
    }
    for (const toolCall of message.tool_calls) {
      retainedToolCallIds.add(toolCall?.id);
    }
    return true;
  });
  return retained.filter((message) => message?.role !== "tool" || retainedToolCallIds.has(message.tool_call_id));
}
function selectContextMessages(messages, historyMessageLimit) {
  if (typeof historyMessageLimit !== "number" || !Number.isInteger(historyMessageLimit) || historyMessageLimit < 0) {
    return messages;
  }
  if (historyMessageLimit === 0) {
    return [];
  }
  let start = Math.max(0, messages.length - historyMessageLimit);
  while (messages[start]?.role === "tool") start++;
  return messages.slice(start);
}
function selectNewRuntimeMessages(runtimeMessages, inputMessageCount) {
  return runtimeMessages.slice(inputMessageCount).filter((message) => message?.role !== "system");
}
function withoutPlanMessages(messages) {
  const planCallIds = /* @__PURE__ */ new Set();
  const projected = [];
  for (const message of messages) {
    if (message?.role === "assistant" && message.tool_calls?.some((call) => call.function?.name === PLAN_TOOL_NAME)) {
      const toolCalls = message.tool_calls.filter((call) => {
        if (call.function?.name !== PLAN_TOOL_NAME) return true;
        planCallIds.add(call.id);
        return false;
      });
      if (toolCalls.length) projected.push({ ...message, tool_calls: toolCalls });
    } else if (message?.role !== "tool" || !planCallIds.has(message.tool_call_id ?? "")) {
      projected.push(message);
    }
  }
  return projected;
}
function emitCompletedToolEvents(messages, callbacks) {
  const toolCallsById = /* @__PURE__ */ new Map();
  for (const message of messages) {
    if (message?.role !== "assistant") {
      continue;
    }
    for (const toolCall of message.tool_calls ?? []) {
      const toolName = toolCall.function?.name ?? "unknown_tool";
      if (RUNTIME_CONTROL_TOOL_NAMES.has(toolName)) {
        continue;
      }
      toolCallsById.set(toolCall.id, toolCall);
      callbacks.onToolCall?.({
        id: toolCall.id,
        name: toolName,
        arguments: toolCall.function?.arguments
      });
    }
  }
  for (const message of messages) {
    if (message?.role !== "tool" || !message.tool_call_id) {
      continue;
    }
    const toolCall = toolCallsById.get(message.tool_call_id);
    if (!toolCall) {
      continue;
    }
    callbacks.onToolResult?.({
      id: message.tool_call_id,
      name: toolCall.function?.name ?? "unknown_tool",
      result: parseSerializedToolResult(message.content),
      arguments: toolCall.function?.arguments
    });
  }
}
async function runChatTurn({
  chat,
  userMessage,
  stream = true,
  onStreamChunk,
  onModelStart,
  onModelResponse,
  onToolCall,
  onToolResult,
  onPlanUpdate,
  handleToolCall,
  humanInputAvailable = true,
  historyMessageLimit,
  builtInSystemPrompt,
  workspaceSystemPrompt,
  projectSystemPrompt,
  skillInventory,
  approvalGate,
  agentConfig,
  abortSignal
}) {
  const runtimeAgentConfig = agentConfig ?? {};
  const runtimeSettings = validateRuntimeEnvironment(process.env, runtimeAgentConfig);
  const environmentDefaults = buildEnvironmentDefaults(runtimeAgentConfig);
  const executionContext = buildExecutionContext({
    ...runtimeAgentConfig,
    abortSignal
  });
  const runtime = createRuntime({
    providers: runtimeSettings.providers,
    skillRoots: buildRuntimeSkillRoots(),
    ...Object.keys(environmentDefaults).length > 0 ? { defaults: environmentDefaults } : {}
  });
  const pendingUserMessage = {
    role: "user",
    content: userMessage,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const contextMessages = selectContextMessages(chat.messages, historyMessageLimit);
  const systemMessages = buildBaseSystemMessages(
    builtInSystemPrompt,
    workspaceSystemPrompt ?? projectSystemPrompt,
    skillInventory
  ).map((message) => humanInputAvailable ? { ...message, content: `${message.content}

${HUMAN_INPUT_BATCH_INSTRUCTION}` } : message);
  const plan = onPlanUpdate ? new TurnPlan(onPlanUpdate) : void 0;
  try {
    const persistedMessages = [...chat.messages, pendingUserMessage];
    const publicMessages = () => plan ? withoutPlanMessages(persistedMessages) : persistedMessages;
    const toolStartTimes = /* @__PURE__ */ new Map();
    const emittedToolCallIds = /* @__PURE__ */ new Set();
    let finalText = "";
    let streamedAssistantText = "";
    let failureError = null;
    let turnCancellation = null;
    let pendingToolCalls = [];
    let budgetExceeded = false;
    const approvedFiles = /* @__PURE__ */ new WeakMap();
    const completionOptions = {
      environment: runtime,
      // Like Claude Code and Codex, a plain reply (no tool calls) ends the turn and is the output.
      defaultTextResponseMode: "final_text",
      ...humanInputAvailable ? {} : { builtIns: BUILT_INS_WITHOUT_HUMAN_INPUT },
      provider: runtimeSettings.provider,
      model: runtimeSettings.model,
      messages: [...systemMessages, ...contextMessages, pendingUserMessage],
      prepareMessages: (messages) => {
        try {
          return prepareContext(messages, runtimeAgentConfig.contextBudget);
        } catch (error) {
          budgetExceeded = error instanceof ContextBudgetError;
          throw error;
        }
      },
      context: { ...executionContext, ...abortSignal ? { abortSignal } : {} },
      ...typeof runtimeAgentConfig.temperature === "number" ? { temperature: runtimeAgentConfig.temperature } : {},
      ...typeof runtimeAgentConfig.maxTokens === "number" ? { maxTokens: runtimeAgentConfig.maxTokens } : {},
      ...typeof runtimeAgentConfig.maxToolTurns === "number" ? { maxConsecutiveToolTurns: runtimeAgentConfig.maxToolTurns } : {},
      ...runtimeAgentConfig.webSearch !== void 0 ? { webSearch: runtimeAgentConfig.webSearch } : {},
      extraTools: [...codingTools(), ...plan ? [plan.tool()] : []],
      ...humanInputAvailable ? {
        onCompletedModelBoundary: ({ response }) => {
          const calls = response.toolCalls ?? [];
          if (response.stopKind !== "length" && calls.length > 1 && calls.some((call) => call.function.name === RUNTIME_HUMAN_INPUT_TOOL_NAME)) {
            throw new Error("Ask for clarification in a separate tool call.");
          }
        }
      } : {},
      onToolApproval: async ({ toolCall, toolName, parsedArguments }) => {
        if (plan && toolName === PLAN_TOOL_NAME || executionContext.toolPermission !== "ask") {
          return { decision: "approve" };
        }
        if (typeof approvalGate?.requestApproval !== "function") {
          return {
            decision: "cancel",
            reason: "dismissed",
            message: `Tool execution denied: approval is unavailable for ${toolName}.`
          };
        }
        const file = toolName === "edit_file" || toolName === "write_file" ? await prepareFileApproval(WORKSPACE_ROOT, toolName, parsedArguments) : void 0;
        const decision = await approvalGate.requestApproval({
          toolCallId: toolCall.id,
          toolName,
          arguments: parsedArguments,
          ...file ? { filePreview: file.preview } : {},
          ...toolName === "shell_cmd" ? { workspace: WORKSPACE_ROOT } : {}
        });
        if (file && decision.decision === "approve") approvedFiles.set(toolCall, file.recheck);
        return decision;
      },
      ...executionContext.toolPermission === "ask" || plan || typeof handleToolCall === "function" ? {
        onToolCall: async ({ toolCall, toolName, parsedArguments, context, executeDefault }) => {
          if (plan && toolName === PLAN_TOOL_NAME) return { handled: false };
          if (executionContext.toolPermission === "ask" && (toolName === "edit_file" || toolName === "write_file")) {
            const recheck = approvedFiles.get(toolCall);
            if (!recheck) throw new Error("Missing file approval");
            approvedFiles.delete(toolCall);
            await recheck();
          }
          if (typeof onToolCall === "function" && !emittedToolCallIds.has(toolCall.id)) {
            emittedToolCallIds.add(toolCall.id);
            toolStartTimes.set(toolCall.id, Date.now());
            onToolCall({
              id: toolCall.id,
              name: toolName,
              arguments: toolCall.function?.arguments
            });
          }
          const handlerResult = await handleToolCall?.({
            toolCall,
            toolName,
            arguments: toolCall.function?.arguments,
            parsedArguments,
            context,
            executeDefault
          });
          return handlerResult?.handled ? { handled: true, result: handlerResult.result } : { handled: false };
        }
      } : {}
    };
    let resumeMessages = completionOptions.messages;
    const handlePendingToolCalls = async () => {
      if (pendingToolCalls.length === 0 || typeof handleToolCall !== "function") {
        return false;
      }
      const toolMessages = [];
      for (const toolCall of pendingToolCalls) {
        const toolName = toolCall.function?.name ?? "unknown_tool";
        const parsedArguments = parseToolCallArguments(toolCall);
        const startedAt = Date.now();
        if (typeof onToolCall === "function" && !emittedToolCallIds.has(toolCall.id)) {
          emittedToolCallIds.add(toolCall.id);
          toolStartTimes.set(toolCall.id, startedAt);
          onToolCall({
            id: toolCall.id,
            name: toolName,
            arguments: toolCall.function?.arguments
          });
        }
        if (toolName === RUNTIME_HUMAN_INPUT_TOOL_NAME) plan?.waitForInput(true);
        const handlerResult = await handleToolCall({
          toolCall,
          toolName,
          arguments: toolCall.function?.arguments,
          parsedArguments,
          context: {
            ...executionContext,
            // `LLMToolExecutionContext.messages` is declared as loose records; the
            // values are unchanged, only their static type is widened.
            messages: [...resumeMessages, ...toolMessages]
          },
          executeDefault: async () => ({
            ok: false,
            status: "unhandled",
            message: `Tool "${toolName}" is host-owned and has no default executor.`
          })
        });
        if (toolName === RUNTIME_HUMAN_INPUT_TOOL_NAME) {
          const pendingHumanInput = {
            toolCallId: toolCall.id,
            toolName,
            request: parsedArguments
          };
          const outcome = handlerResult?.handled ? normalizeAskUserInputOutcome(pendingHumanInput, handlerResult.result) : {
            status: "cancelled",
            reason: "invalid",
            message: "ask_user_input request was invalid or could not be rendered."
          };
          if (outcome.status === "cancelled") {
            turnCancellation = {
              kind: "human_input",
              reason: outcome.reason,
              toolCallId: toolCall.id,
              toolName,
              ...outcome.message ? { message: outcome.message } : {}
            };
            return false;
          }
          plan?.waitForInput(false);
          const toolMessage2 = createAskUserInputResult(pendingHumanInput, outcome);
          toolMessages.push(toolMessage2);
          if (typeof onToolResult === "function") {
            onToolResult({
              id: toolCall.id,
              name: toolName,
              result: outcome,
              arguments: toolCall.function?.arguments,
              durationMs: Date.now() - startedAt
            });
          }
          persistedMessages.push({
            ...toolMessage2,
            createdAt: (/* @__PURE__ */ new Date()).toISOString()
          });
          continue;
        }
        if (!handlerResult?.handled) {
          return false;
        }
        const resultValue = handlerResult.result;
        const toolMessage = {
          role: "tool",
          tool_call_id: toolCall.id,
          content: serializeToolResult(resultValue)
        };
        toolMessages.push(toolMessage);
        if (typeof onToolResult === "function") {
          onToolResult({
            id: toolCall.id,
            name: toolName,
            result: resultValue,
            arguments: toolCall.function?.arguments,
            durationMs: Date.now() - startedAt
          });
        }
        persistedMessages.push({
          ...toolMessage,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      completionOptions.messages = [...resumeMessages, ...toolMessages];
      pendingToolCalls = [];
      return true;
    };
    while (true) {
      pendingToolCalls = [];
      resumeMessages = completionOptions.messages;
      if (!stream) {
        const completionResult = await complete(completionOptions).catch((error) => {
          if (budgetExceeded && error.result) return error.result;
          throw error;
        });
        emitModelResponse(onModelResponse, completionResult.raw, void 0);
        resumeMessages = completionResult.messages ?? completionOptions.messages;
        if (completionResult.status === "failed") {
          failureError = String(completionResult.error || "LLM turn failed.");
        } else if (completionResult.status === "tool_calls") {
          pendingToolCalls = completionResult.toolCalls ?? [];
        } else if (completionResult.status === "cancelled") {
          if (completionResult.cancellation) {
            turnCancellation = completionResult.cancellation;
          } else {
            failureError = "LLM turn was cancelled without cancellation metadata.";
          }
        } else if (completionResult.status === "completed" && typeof completionResult.output === "string") {
          finalText = completionResult.output;
        } else {
          failureError = `LLM turn failed with status ${completionResult.status}.`;
        }
        const newMessages = selectNewRuntimeMessages(
          resumeMessages,
          completionOptions.messages.length
        );
        const runtimeMessages = plan ? withoutPlanMessages(newMessages) : newMessages;
        emitCompletedToolEvents(runtimeMessages, { onToolCall, onToolResult });
        for (const message of runtimeMessages) {
          for (const toolCall of message?.role === "assistant" ? message.tool_calls ?? [] : []) {
            emittedToolCallIds.add(toolCall.id);
          }
          persistedMessages.push({
            ...message,
            createdAt: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
        if (finalText.trim() && !runtimeMessages.some((message) => message?.role === "assistant" && String(message.content ?? "") === finalText)) {
          persistedMessages.push({
            role: "assistant",
            content: finalText,
            createdAt: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      }
      if (stream) {
        for await (const event of streamComplete(completionOptions)) {
          switch (event.type) {
            case "model_start":
              onModelStart?.();
              break;
            case "text_delta":
              break;
            case "reasoning_delta":
              if (typeof onStreamChunk === "function") {
                onStreamChunk({ reasoningContent: event.delta });
              }
              break;
            case "answer_delta":
              plan?.settle("completed");
              streamedAssistantText += event.delta;
              if (typeof onStreamChunk === "function") {
                onStreamChunk({ content: event.delta });
              }
              break;
            case "assistant_message":
              emitModelResponse(
                onModelResponse,
                void 0,
                event.message.tool_calls?.length ? "tool_calls" : "text"
              );
              if (event.message.tool_calls?.length) {
                persistedMessages.push({
                  ...event.message,
                  createdAt: (/* @__PURE__ */ new Date()).toISOString()
                });
              }
              break;
            case "tool_start":
              if (plan && event.toolCall.function.name === PLAN_TOOL_NAME) break;
              toolStartTimes.set(event.toolCall.id, Date.now());
              if (typeof onToolCall === "function" && !emittedToolCallIds.has(event.toolCall.id)) {
                emittedToolCallIds.add(event.toolCall.id);
                onToolCall({
                  id: event.toolCall.id,
                  name: event.toolCall.function?.name ?? "unknown_tool",
                  arguments: event.toolCall.function?.arguments
                });
              }
              break;
            case "tool_result":
            case "tool_error": {
              const resultValue = event.type === "tool_result" ? event.result : { error: event.error };
              const toolName = event.toolCall.function?.name ?? "unknown_tool";
              if (plan && toolName === PLAN_TOOL_NAME) break;
              const startedAt = toolStartTimes.get(event.toolCall.id);
              if (typeof onToolResult === "function") {
                onToolResult({
                  id: event.toolCall.id,
                  name: toolName,
                  result: resultValue,
                  arguments: event.toolCall.function?.arguments,
                  ...typeof startedAt === "number" ? { durationMs: Date.now() - startedAt } : {}
                });
              }
              persistedMessages.push({
                role: "tool",
                tool_call_id: event.toolCall.id,
                content: serializeToolResult(resultValue),
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
              break;
            }
            case "completed":
              emitModelResponse(onModelResponse, event.result.raw, void 0);
              if (event.result.status === "completed" && typeof event.result.output === "string") {
                finalText = event.result.output;
                plan?.settle("completed");
                if (typeof onStreamChunk === "function") {
                  const remainingFinalText = finalText.startsWith(streamedAssistantText) ? finalText.slice(streamedAssistantText.length) : streamedAssistantText ? "" : finalText;
                  if (remainingFinalText) {
                    streamedAssistantText += remainingFinalText;
                    onStreamChunk({ content: remainingFinalText });
                  }
                }
                persistedMessages.push({
                  role: "assistant",
                  content: finalText,
                  createdAt: (/* @__PURE__ */ new Date()).toISOString()
                });
              }
              break;
            case "tool_calls": {
              emitModelResponse(onModelResponse, event.result.raw, void 0);
              pendingToolCalls = event.result.toolCalls ?? [];
              resumeMessages = event.result.messages ?? resumeMessages;
              for (const toolCall of pendingToolCalls) {
                if (typeof onToolCall === "function" && !emittedToolCallIds.has(toolCall.id)) {
                  emittedToolCallIds.add(toolCall.id);
                  onToolCall({
                    id: toolCall.id,
                    name: toolCall.function?.name ?? "unknown_tool",
                    arguments: toolCall.function?.arguments
                  });
                }
              }
              break;
            }
            case "cancelled":
              emitModelResponse(onModelResponse, event.result.raw, void 0);
              if (event.result.cancellation) {
                turnCancellation = event.result.cancellation;
              } else {
                failureError = "LLM turn was cancelled without cancellation metadata.";
              }
              break;
            case "failed":
              emitModelResponse(onModelResponse, event.result.raw, void 0);
              failureError = String(event.result.error || `LLM turn failed with status ${event.result.status}.`);
              break;
            default:
              break;
          }
        }
      }
      if (failureError || turnCancellation || pendingToolCalls.length === 0) {
        break;
      }
      if (!await handlePendingToolCalls()) {
        break;
      }
    }
    if (failureError) {
      if (budgetExceeded && persistedMessages.slice(chat.messages.length + 1).some((m) => m.role === "tool")) {
        return { status: "failed", assistantText: "", messages: publicMessages(), error: failureError };
      }
      throw new Error(failureError);
    }
    if (turnCancellation) {
      plan?.settle("stopped", turnCancellation.kind === "tool_approval" ? "Tool approval did not go through." : "The requested input was not supplied.");
      return {
        status: "cancelled",
        cancellation: turnCancellation,
        assistantText: "",
        messages: publicMessages()
      };
    }
    if (pendingToolCalls.length > 0) {
      return {
        status: "tool_calls",
        toolCalls: pendingToolCalls,
        assistantText: finalText.trim(),
        messages: publicMessages()
      };
    }
    if (!finalText.trim()) {
      throw new Error("LLM turn ended without a final text response.");
    }
    plan?.settle("completed");
    return {
      status: "completed",
      assistantText: finalText.trim(),
      messages: publicMessages()
    };
  } finally {
    plan?.settle(abortSignal?.aborted ? "stopped" : "unfinished");
    await runtime.dispose();
  }
}

// core/workspace-environment.ts
import fs3 from "node:fs";
import path3 from "node:path";
import { config as loadDotEnvConfig } from "dotenv";
var DOTENV_ALLOWED_ENV_KEYS = /* @__PURE__ */ new Set([
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GOOGLE_API_KEY",
  "XAI_API_KEY",
  "OPENAI_COMPATIBLE_API_KEY",
  "OPENAI_COMPATIBLE_BASE_URL",
  "OLLAMA_BASE_URL",
  "AZURE_OPENAI_API_KEY",
  "AZURE_OPENAI_RESOURCE_NAME",
  "AZURE_OPENAI_DEPLOYMENT_NAME",
  "AZURE_OPENAI_API_VERSION",
  "AGENT_CLI_PROVIDER",
  "AGENT_CLI_MODEL",
  "AGENT_CLI_TEMPERATURE",
  "AGENT_CLI_MAX_TOKENS",
  "AGENT_CLI_CONTEXT_BUDGET",
  "AGENT_CLI_MAX_TOOL_TURNS",
  "AGENT_CLI_TOOL_PERMISSION",
  "AGENT_CLI_REASONING_EFFORT",
  "AGENT_CLI_PAST_MESSAGES",
  "AGENT_CLI_STREAM",
  "AGENT_CLI_STREAM_TRACE",
  "AGENT_CLI_WEB_SEARCH",
  "AGENT_CLI_GLOBAL_SKILLS"
]);
var DOTENV_EXAMPLE_CONTENT = `# Keep .env limited to credentials and Agent CLI runtime defaults.
# CLI flags override these runtime defaults.

# Agent CLI runtime
AGENT_CLI_PROVIDER=ollama
AGENT_CLI_MODEL=emma4:e4b
AGENT_CLI_TEMPERATURE=1
AGENT_CLI_MAX_TOKENS=4096
AGENT_CLI_CONTEXT_BUDGET=32000
AGENT_CLI_MAX_TOOL_TURNS=24
AGENT_CLI_TOOL_PERMISSION=ask
AGENT_CLI_REASONING_EFFORT=medium
AGENT_CLI_PAST_MESSAGES=20
AGENT_CLI_STREAM=true
AGENT_CLI_STREAM_TRACE=false
AGENT_CLI_WEB_SEARCH=false
AGENT_CLI_GLOBAL_SKILLS=false

# Provider credentials
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_API_KEY=
XAI_API_KEY=

# OpenAI-compatible
OPENAI_COMPATIBLE_API_KEY=
OPENAI_COMPATIBLE_BASE_URL=

# Ollama
OLLAMA_BASE_URL=http://localhost:11434/v1

# Azure OpenAI
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_RESOURCE_NAME=
AZURE_OPENAI_DEPLOYMENT_NAME=
# AZURE_OPENAI_API_VERSION=
`;
var loadedDotEnvPaths = /* @__PURE__ */ new Set();
var workspaceDotEnvOriginalValues = /* @__PURE__ */ new Map();
var workspaceDotEnvManagedKeys = /* @__PURE__ */ new Set();
function resolveWorkspaceDotEnvPath(workspaceRoot = WORKSPACE_ROOT) {
  return path3.join(workspaceRoot || process.cwd(), ".env");
}
function ensureDotEnvExampleFile(dotEnvPath) {
  if (fs3.existsSync(dotEnvPath)) {
    return;
  }
  const examplePath = path3.join(path3.dirname(dotEnvPath), ".env.example");
  if (fs3.existsSync(examplePath)) {
    return;
  }
  try {
    fs3.writeFileSync(examplePath, DOTENV_EXAMPLE_CONTENT, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return;
    }
    throw error;
  }
}
function restoreManagedDotEnvKeys(parsedEnvironment) {
  for (const key of workspaceDotEnvManagedKeys) {
    if (Object.hasOwn(parsedEnvironment, key)) {
      continue;
    }
    const originalValue = workspaceDotEnvOriginalValues.get(key);
    if (typeof originalValue === "undefined") {
      delete process.env[key];
    } else {
      process.env[key] = originalValue;
    }
    workspaceDotEnvManagedKeys.delete(key);
  }
}
function loadAllowedDotEnvEnvironment(workspaceRoot = WORKSPACE_ROOT, options = {}) {
  const dotEnvPath = resolveWorkspaceDotEnvPath(workspaceRoot);
  if (!options.refresh && loadedDotEnvPaths.has(dotEnvPath)) {
    return;
  }
  loadedDotEnvPaths.add(dotEnvPath);
  ensureDotEnvExampleFile(dotEnvPath);
  const parsed = loadDotEnvConfig({
    processEnv: {},
    path: dotEnvPath,
    quiet: true
  }).parsed ?? {};
  if (options.refresh) {
    restoreManagedDotEnvKeys(parsed);
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (!DOTENV_ALLOWED_ENV_KEYS.has(key)) {
      continue;
    }
    if (!workspaceDotEnvManagedKeys.has(key) && typeof process.env[key] === "string" && process.env[key].trim()) {
      continue;
    }
    if (!workspaceDotEnvOriginalValues.has(key)) {
      workspaceDotEnvOriginalValues.set(key, process.env[key]);
    }
    process.env[key] = value;
    workspaceDotEnvManagedKeys.add(key);
  }
}
function prepareWorkspaceEnvironment(workspaceRoot, options = {}) {
  const resolvedRoot = configureWorkspaceRoot(workspaceRoot);
  loadAllowedDotEnvEnvironment(resolvedRoot, { refresh: options.refreshDotEnv === true });
  return resolvedRoot;
}

// core/chat-store.ts
import { randomUUID } from "node:crypto";
import { promises as fs4 } from "node:fs";
import path4 from "node:path";
function createChatId(now = /* @__PURE__ */ new Date()) {
  const timestamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `${timestamp}-${randomUUID().slice(0, 8)}`;
}
function normalizeTimestamp(value, fallbackTimestamp) {
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return fallbackTimestamp;
}
function pickLatestTimestamp(values) {
  let latestTimestamp = "";
  let latestValue = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    const normalizedValue = typeof value === "string" ? value.trim() : value instanceof Date ? value.toISOString() : "";
    if (!normalizedValue) {
      continue;
    }
    const parsedValue = Date.parse(normalizedValue);
    if (!Number.isFinite(parsedValue)) {
      continue;
    }
    if (!latestTimestamp || parsedValue > latestValue) {
      latestTimestamp = normalizedValue;
      latestValue = parsedValue;
    }
  }
  return latestTimestamp;
}
function normalizeToolCalls(value) {
  return Array.isArray(value) ? value : void 0;
}
function normalizePersistedMessage(message, fallbackTimestamp) {
  if (!message || typeof message !== "object") {
    throw new Error("Encountered an invalid chat message while persisting the session.");
  }
  const role = String(message.role ?? "").trim();
  const content = String(message.content ?? "");
  if (!role) {
    throw new Error("Encountered a chat message without a role while persisting the session.");
  }
  const toolCalls = normalizeToolCalls(message.tool_calls);
  return {
    role,
    content,
    createdAt: normalizeTimestamp(message.createdAt, fallbackTimestamp),
    ...typeof message.tool_call_id === "string" ? { tool_call_id: message.tool_call_id } : {},
    ...toolCalls ? { tool_calls: toolCalls } : {}
  };
}
async function writeJsonAtomic(filePath, value) {
  const directoryPath = path4.dirname(filePath);
  const fileName = path4.basename(filePath);
  const temporaryPath = path4.join(directoryPath, `.${fileName}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`);
  await fs4.mkdir(directoryPath, { recursive: true });
  await fs4.writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}
`, "utf8");
  await fs4.rename(temporaryPath, filePath);
}
async function writeTextAtomic(filePath, text) {
  const directoryPath = path4.dirname(filePath);
  const fileName = path4.basename(filePath);
  const temporaryPath = path4.join(directoryPath, `.${fileName}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`);
  await fs4.mkdir(directoryPath, { recursive: true });
  await fs4.writeFile(temporaryPath, text, "utf8");
  await fs4.rename(temporaryPath, filePath);
}
async function writeJsonlAtomic(filePath, values) {
  const serialized = values.length > 0 ? `${values.map((value) => JSON.stringify(value)).join("\n")}
` : "";
  await writeTextAtomic(filePath, serialized);
}
async function appendJsonl(filePath, values) {
  if (!Array.isArray(values) || values.length === 0) {
    return;
  }
  await fs4.mkdir(path4.dirname(filePath), { recursive: true });
  const serialized = `${values.map((value) => JSON.stringify(value)).join("\n")}
`;
  await fs4.appendFile(filePath, serialized, "utf8");
}
async function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(await fs4.readFile(filePath, "utf8"));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
async function pathExists(filePath) {
  try {
    await fs4.access(filePath);
    return true;
  } catch {
    return false;
  }
}
async function ensureTextFile(filePath, defaultText = "") {
  if (await pathExists(filePath)) {
    return;
  }
  await writeTextAtomic(filePath, defaultText);
}
async function readJsonl(filePath) {
  let rawContent;
  try {
    rawContent = await fs4.readFile(filePath, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new Error(`Missing chat session file: ${filePath}`);
    }
    throw error;
  }
  const lines = rawContent.split(/\r?\n/u).filter(Boolean);
  try {
    return lines.map((line) => JSON.parse(line));
  } catch {
    throw new Error(`Invalid chat session file: ${filePath}`);
  }
}
function createEmptyChat() {
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: createChatId(),
    createdAt,
    updatedAt: createdAt,
    messages: []
  };
}
async function readCurrentChatId() {
  const current = await readJsonIfPresent(CURRENT_CHAT_PATH);
  const chatId = String(
    current && typeof current === "object" && "chatId" in current ? current.chatId ?? "" : ""
  ).trim();
  return isSafeChatId(chatId) ? chatId : "";
}
async function writeCurrentChatId(chatId) {
  await writeJsonAtomic(CURRENT_CHAT_PATH, {
    chatId,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function persistChat(chat) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const messages = chat.messages.map((message) => normalizePersistedMessage(message, now));
  const createdAt = normalizeTimestamp(chat.createdAt, now);
  const updatedAt = pickLatestTimestamp([
    chat.updatedAt,
    messages.at(-1)?.createdAt,
    createdAt
  ]) || now;
  const metadata = {
    id: chat.id,
    createdAt,
    updatedAt,
    messageCount: messages.length
  };
  await writeJsonAtomic(buildChatMetadataPath(chat.id), metadata);
  await writeJsonlAtomic(buildChatMessagesPath(chat.id), messages);
  await ensureTextFile(buildChatSummaryPath(chat.id));
  return {
    ...metadata,
    messages
  };
}
async function loadChatMetadata(chatId) {
  const metadataPath = buildChatMetadataPath(chatId);
  let rawContent;
  try {
    rawContent = await fs4.readFile(metadataPath, "utf8");
  } catch {
    throw new Error(`Missing chat session file: ${buildChatMessagesPath(chatId)}`);
  }
  try {
    return JSON.parse(rawContent);
  } catch {
    throw new Error(`Invalid chat session file: ${metadataPath}`);
  }
}
async function loadChatById(chatId) {
  const normalizedChatId = assertSafeChatId(chatId);
  await ensureWorkspaceStorage();
  const metadata = await loadChatMetadata(normalizedChatId);
  const messages = (await readJsonl(buildChatMessagesPath(normalizedChatId))).map((message) => normalizePersistedMessage(message, (/* @__PURE__ */ new Date()).toISOString()));
  return {
    id: String(metadata.id ?? normalizedChatId),
    createdAt: String(metadata.createdAt ?? ""),
    updatedAt: String(metadata.updatedAt ?? ""),
    messages
  };
}
async function listPersistedChats() {
  await ensureWorkspaceStorage();
  const currentChatId = await readCurrentChatId();
  const entries = await fs4.readdir(CHATS_ROOT, { withFileTypes: true });
  const chats = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const chatId = String(entry.name ?? "").trim();
    if (!chatId) {
      continue;
    }
    const metadata = await readJsonIfPresent(buildChatMetadataPath(chatId));
    if (!metadata || typeof metadata !== "object") {
      continue;
    }
    chats.push({
      id: String(metadata.id ?? chatId),
      createdAt: String(metadata.createdAt ?? ""),
      updatedAt: String(metadata.updatedAt ?? ""),
      messageCount: Number(metadata.messageCount ?? 0),
      isCurrent: String(metadata.id ?? chatId) === currentChatId
    });
  }
  return chats.sort((left, right) => {
    const leftTimestamp = Date.parse(left.updatedAt || left.createdAt || "0");
    const rightTimestamp = Date.parse(right.updatedAt || right.createdAt || "0");
    if (Number.isFinite(leftTimestamp) && Number.isFinite(rightTimestamp) && leftTimestamp !== rightTimestamp) {
      return rightTimestamp - leftTimestamp;
    }
    return left.id.localeCompare(right.id);
  });
}
async function createPersistedChat(options = {}) {
  const chat = createEmptyChat();
  await persistCompletedChat({
    chat,
    messages: chat.messages,
    setCurrent: options.setCurrent !== false
  });
  return chat;
}
async function setCurrentChat(chatId) {
  assertSafeChatId(chatId);
  await ensureWorkspaceStorage();
  const chat = await loadChatById(chatId);
  await writeCurrentChatId(chat.id);
  return chat;
}
async function loadRequestedChat({ newChat }) {
  await ensureWorkspaceStorage();
  if (newChat) {
    return await createPersistedChat();
  }
  const chatId = await readCurrentChatId();
  if (!chatId) {
    return await createPersistedChat();
  }
  try {
    return await loadChatById(chatId);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Missing chat session file: ")) {
      return await createPersistedChat();
    }
    throw error;
  }
}
async function persistCompletedChat({ chat, messages, setCurrent = true }) {
  assertSafeChatId(chat?.id);
  await ensureWorkspaceStorage();
  const persistedChat = await persistChat({
    id: chat.id,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    messages
  });
  if (setCurrent) {
    await writeCurrentChatId(chat.id);
  }
  return persistedChat;
}
async function clearPersistedChatEvents(chat) {
  await ensureWorkspaceStorage();
  await writeTextAtomic(buildChatEventsPath(chat.id), "");
}
async function persistStreamTraceEvents({ chat, streamTraceEvents }) {
  if (!Array.isArray(streamTraceEvents) || streamTraceEvents.length === 0) {
    return null;
  }
  await ensureWorkspaceStorage();
  const eventsPath = buildChatEventsPath(chat.id);
  await appendJsonl(eventsPath, streamTraceEvents.map((event) => ({
    kind: "stream_trace",
    chatId: chat.id,
    type: String(event.type ?? ""),
    text: String(event.text ?? ""),
    createdAt: normalizeTimestamp(event.createdAt, (/* @__PURE__ */ new Date()).toISOString()),
    ...typeof event.stopKind === "string" && event.stopKind.trim() ? { stopKind: event.stopKind } : {},
    ...typeof event.finishReason === "string" && event.finishReason.trim() ? { finishReason: event.finishReason } : {},
    ...event.usage && typeof event.usage === "object" ? { usage: event.usage } : {}
  })));
  return eventsPath;
}

// cli/src/human-input-ui.ts
var EXIT_HUMAN_INPUT_TOKEN = ":exit";
var ESCAPE_HUMAN_INPUT_PREFIX = "\\";
var HUMAN_INPUT_TOOL_NAME = "ask_user_input";
function isHumanInputToolName(toolName) {
  return toolName === HUMAN_INPUT_TOOL_NAME;
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseJsonRecord(value) {
  if (isRecord2(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  try {
    const parsed = JSON.parse(value);
    return isRecord2(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function hasOnlyKeys(record, allowedKeys) {
  const allowed = new Set(allowedKeys);
  return Object.keys(record).every((key) => allowed.has(key));
}
function readRequiredString(record, fieldName) {
  const value = record[fieldName];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function sanitizeDisplayText(value) {
  return value.replace(/\s{2,}/g, " ").trim();
}
function parseHumanInputOption(value) {
  if (!isRecord2(value) || !hasOnlyKeys(value, ["id", "label", "description"])) {
    return null;
  }
  const id = readRequiredString(value, "id");
  const label = readRequiredString(value, "label");
  const description = value.description;
  if (!id || !label || description !== void 0 && typeof description !== "string") {
    return null;
  }
  return {
    id,
    label: sanitizeDisplayText(label),
    ...typeof description === "string" && description.trim() ? { description: sanitizeDisplayText(description) } : {}
  };
}
function parseHumanInputQuestion(value, selectionType) {
  if (!isRecord2(value) || !hasOnlyKeys(value, ["header", "id", "question", "allowOther", "options"])) {
    return null;
  }
  const header = readRequiredString(value, "header");
  const id = readRequiredString(value, "id");
  const question = readRequiredString(value, "question");
  if (!header || !id || !question || !Array.isArray(value.options) || value.options.length < 2) {
    return null;
  }
  if (value.allowOther !== void 0 && typeof value.allowOther !== "boolean") {
    return null;
  }
  if (selectionType === "multiple-select" && value.allowOther === true) {
    return null;
  }
  const options = value.options.map(parseHumanInputOption);
  if (options.some((option) => option === null)) {
    return null;
  }
  const normalizedOptions = options;
  if (new Set(normalizedOptions.map((option) => option.id)).size !== normalizedOptions.length) {
    return null;
  }
  return {
    header: sanitizeDisplayText(header),
    id,
    question: sanitizeDisplayText(question),
    options: normalizedOptions,
    ...value.allowOther === true ? { allowOther: true } : {}
  };
}
function parseHumanInputRequest(toolName, payload, fallbackRequestId = "") {
  if (!isHumanInputToolName(toolName)) {
    return null;
  }
  const record = parseJsonRecord(payload);
  if (!record || !hasOnlyKeys(record, ["type", "allowSkip", "questions"])) {
    return null;
  }
  const rawType = record.type;
  if (rawType !== void 0 && rawType !== "single-select" && rawType !== "multiple-select") {
    return null;
  }
  if (record.allowSkip !== void 0 && typeof record.allowSkip !== "boolean") {
    return null;
  }
  if (!Array.isArray(record.questions) || record.questions.length === 0) {
    return null;
  }
  const type = rawType === "multiple-select" ? "multiple-select" : "single-select";
  const questions = record.questions.map((value) => parseHumanInputQuestion(value, type));
  if (questions.some((question) => question === null)) {
    return null;
  }
  const normalizedQuestions = questions;
  if (new Set(normalizedQuestions.map((question) => question.id)).size !== normalizedQuestions.length) {
    return null;
  }
  return {
    toolName: HUMAN_INPUT_TOOL_NAME,
    requestId: fallbackRequestId,
    type,
    allowSkip: record.allowSkip === true,
    questions: normalizedQuestions
  };
}
function resolveHumanInputOption(question, token) {
  const exactOption = question.options.find((option) => option.id === token);
  if (exactOption) {
    return exactOption;
  }
  const index = Number(token);
  if (Number.isInteger(index) && index >= 1 && index <= question.options.length) {
    return question.options[index - 1] ?? null;
  }
  return null;
}
function prepareHumanInputSelection(question, rawInput) {
  const trimmedInput = rawInput.trim();
  if (question.options.some((option) => option.id === trimmedInput)) {
    return { cancelled: false, value: trimmedInput };
  }
  if (trimmedInput === EXIT_HUMAN_INPUT_TOKEN) {
    return { cancelled: true };
  }
  if (trimmedInput.startsWith(ESCAPE_HUMAN_INPUT_PREFIX)) {
    return { cancelled: false, value: trimmedInput.slice(ESCAPE_HUMAN_INPUT_PREFIX.length) };
  }
  return { cancelled: false, value: trimmedInput };
}
function parseAnswer(question, selectionType, rawInput) {
  const trimmedInput = rawInput.trim();
  if (selectionType === "single-select") {
    const option = resolveHumanInputOption(question, trimmedInput);
    if (option) {
      return option.id;
    }
    if (question.allowOther === true) {
      return trimmedInput;
    }
    if (trimmedInput.includes(",")) {
      return { error: "Select exactly one option." };
    }
    return { error: `Unknown option: ${trimmedInput}` };
  }
  const tokens = trimmedInput.split(",").map((token) => token.trim()).filter(Boolean);
  const selectedOptionIds = [];
  for (const token of tokens) {
    const option = resolveHumanInputOption(question, token);
    if (!option) {
      return { error: `Unknown option: ${token}` };
    }
    if (selectedOptionIds.includes(option.id)) {
      return { error: `Duplicate option: ${token}` };
    }
    selectedOptionIds.push(option.id);
  }
  return selectedOptionIds;
}
function formatHumanInputCheckpoint(request, question) {
  const lines = [question.question, ""];
  question.options.forEach((option, index) => {
    const description = option.description ? ` - ${option.description}` : "";
    lines.push(`  ${index + 1}. ${option.label}${description}`);
  });
  lines.push(`  ${EXIT_HUMAN_INPUT_TOKEN}. Exit UI`);
  if (request.allowSkip) {
    lines.push("", "  Press Enter to skip.");
  }
  return `${lines.join("\n")}
`;
}
function createHumanInputPrompt(request, question) {
  const selectionHint = request.type === "multiple-select" ? "Select numbers or option ids separated by commas" : "Select a number or option id";
  const freeformHint = question.allowOther === true ? ", or type a custom answer" : "";
  const skipHint = request.allowSkip ? ", or press Enter to skip" : "";
  return `${selectionHint}${freeformHint}${skipHint}. Enter ${EXIT_HUMAN_INPUT_TOKEN} to exit UI; prefix it with \\ to answer literally: `;
}
async function collectHumanInputAnswer(request, prompt, output) {
  if (!prompt) {
    return {
      status: "cancelled",
      reason: "dismissed",
      message: "Interactive input is unavailable for ask_user_input."
    };
  }
  const answers = {};
  for (const question of request.questions) {
    output.write(`
${formatHumanInputCheckpoint(request, question)}`);
    while (true) {
      const rawSelection = await prompt.question(createHumanInputPrompt(request, question));
      const preparedSelection = prepareHumanInputSelection(question, rawSelection);
      if (!("value" in preparedSelection)) {
        return {
          status: "cancelled",
          reason: "dismissed",
          message: "User cancelled input."
        };
      }
      if (!preparedSelection.value) {
        if (request.allowSkip) {
          return {
            status: "cancelled",
            reason: "skipped",
            message: "User skipped input."
          };
        }
        output.write("Select an option before continuing.\n");
        continue;
      }
      const answer = parseAnswer(question, request.type, preparedSelection.value);
      if (!isRecord2(answer) || !("error" in answer)) {
        answers[question.id] = answer;
        break;
      }
      output.write(`${answer.error}
`);
    }
  }
  return {
    status: "answered",
    answers
  };
}

// cli/src/completed-activity.ts
function category(name) {
  switch (name) {
    case "read_file":
      return "file read";
    case "write_file":
      return "file write";
    case "edit_file":
      return "edit";
    case "search_content":
    case "search_files":
      return "search";
    case "list_files":
      return "listing";
    case "shell_cmd":
      return "command";
    case "load_skill":
      return "skill load";
    default:
      return "tool";
  }
}
function colored(label, ok) {
  return (ok ? "\x1B[32m\u2713 " : "\x1B[31m\u2717 ") + label + "\x1B[0m";
}
var CompletedActivity = class {
  groups = /* @__PURE__ */ new Map();
  failed = 0;
  passed = 0;
  add(view) {
    const ok = view.ok && !(typeof view.raw === "string" && view.raw.startsWith("Error:"));
    const action = ok && view.testsPassed ? "test run" : category(view.name);
    const key = action + ok;
    const group = this.groups.get(key) ?? { action, ok, count: 0 };
    group.count++;
    this.groups.set(key, group);
    if (ok) this.passed++;
    else this.failed++;
  }
  format(width) {
    const parts = [];
    let length = 0;
    for (const { action, ok, count: count2 } of this.groups.values()) {
      const plural = count2 === 1 ? "" : action === "search" ? "es" : "s";
      let label2 = count2 + " " + action + plural;
      if (!ok) label2 += " failed";
      else if (action === "test run") label2 = count2 === 1 ? "Tests passed" : label2 + " passed";
      else if (action === "command") label2 += " succeeded";
      length += label2.length + 2 + (parts.length ? 3 : 0);
      parts.push(colored(label2, ok));
    }
    if (length <= width) return parts.join(" \xB7 ");
    const failures = this.failed + " failed";
    const successes = this.passed + " done";
    if (this.failed && this.passed && failures.length + successes.length + 7 <= width) {
      return colored(successes, true) + " \xB7 " + colored(failures, false);
    }
    const label = this.failed ? failures : successes;
    if (label.length + 2 <= width) return colored(label, !this.failed);
    const count = String(this.failed || this.passed);
    return count.length + 2 <= width ? colored(count, !this.failed) : "";
  }
};

// cli/src/pending-display.ts
var frames = "\u280B\u2819\u2839\u2838\u283C\u2834\u2826\u2827\u2807\u280F";
var erase = "\r\x1B[2K";
function activity(tool) {
  switch (tool) {
    case void 0:
      return "Waiting for model";
    case "shell_cmd":
      return "Running command";
    case "list_files":
      return "Listing files";
    case "search_files":
    case "search_content":
      return "Searching files";
    case "read_file":
      return "Reading file";
    case "edit_file":
      return "Editing file";
    case "write_file":
      return "Writing file";
    case "create_directory":
      return "Creating directory";
    case "load_skill":
      return "Loading skill";
    default:
      return "Running tool";
  }
}
function createPendingDisplay(output) {
  const started = performance.now();
  let interval;
  let visible;
  let wroteText = false;
  let cursorAtLineStart = true;
  function eraseFrame() {
    const previous = visible;
    if (previous) {
      output.write(previous === "summary" ? erase + "\x1B[1A" + erase : erase);
      visible = void 0;
      cursorAtLineStart = true;
    }
    return previous;
  }
  function clear() {
    clearInterval(interval);
    interval = void 0;
    return eraseFrame();
  }
  return {
    start({ tool, tools, step, verboseCall, completed }) {
      if (!output.isTTY) return;
      clear();
      const label = activity(tool);
      let lastWidth = 0;
      const render = () => {
        const ms = performance.now() - started;
        const seconds = Math.floor(ms / 1e3);
        const time = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
        const spinner = frames[Math.floor(ms / 125) % frames.length];
        const width = (output.columns || 80) - 1;
        let line = `${spinner} ${label} \xB7 ${time}`;
        if (line.length > width) line = `${spinner} ${time}`;
        if (step && line.length + step.length + 3 <= width) line += " \xB7 " + step;
        const count = ` \xB7 ${tools} tool${tools === 1 ? "" : "s"}`;
        if (tools && line.length + count.length <= width) line += count;
        if (completed && width !== lastWidth) eraseFrame();
        lastWidth = width;
        if (!visible) {
          if (verboseCall || !cursorAtLineStart) output.write("\n");
          const summary = completed?.format(width);
          output.write((summary ? summary + "\n" : "") + line.slice(0, width));
          visible = summary ? "summary" : verboseCall ? "verbose-tool" : "status";
        } else {
          output.write(erase + line.slice(0, width));
        }
      };
      if (!verboseCall) render();
      interval = setInterval(render, 125);
      interval.unref?.();
    },
    clear,
    writeText(text) {
      clear();
      if (text) {
        wroteText = true;
        output.write(text);
        cursorAtLineStart = /(?:\r?\n|\r)$/u.test(text);
      }
    },
    noteExternalOutput() {
      wroteText = true;
      cursorAtLineStart = false;
    },
    hasWrittenText() {
      return wroteText;
    }
  };
}

// cli/src/tool-approval-ui.ts
import path5 from "node:path";

// cli/src/tool-trace-renderer.ts
var MAX_COMMAND_WIDTH = 100;
var MAX_PREVIEW_LINES = 5;
var MAX_PREVIEW_LINE_WIDTH = 120;
var MAX_VERBOSE_JSON_WIDTH = 320;
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function stringifyCompact(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}
function parseJsonRecord2(value) {
  if (isRecord3(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  try {
    const parsed = JSON.parse(value);
    return isRecord3(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function truncateOneLine(value, maxWidth) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxWidth) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, maxWidth - 1)).trimEnd()}...`;
}
function countLines(value) {
  if (!value) {
    return 0;
  }
  const normalized = value.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines.length;
}
function previewLines(value, maxLines = MAX_PREVIEW_LINES, maxWidth = MAX_PREVIEW_LINE_WIDTH) {
  const normalized = value.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n").map((line) => line.trimEnd()).filter((line) => line.trim().length > 0).map((line) => truncateOneLine(line, maxWidth));
  const compactLines = lines.filter((line) => !/^[\[{]$|^[}\])][,]?$/.test(line.trim()));
  if (compactLines.length > 0) {
    return compactLines.slice(0, maxLines);
  }
  if (lines.length <= maxLines) {
    return lines;
  }
  const closingLine = lines.at(-1);
  if (closingLine && /^[}\])][,]?$/.test(closingLine.trim())) {
    return [
      ...lines.slice(0, maxLines),
      closingLine
    ];
  }
  return lines.slice(0, maxLines);
}
function readFirstString(record, ...keys) {
  if (!record) {
    return null;
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return null;
}
function readFirstNumber(record, ...keys) {
  if (!record) {
    return null;
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}
function readFirstBoolean(record, ...keys) {
  if (!record) {
    return null;
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean") {
      return value;
    }
  }
  return null;
}
function formatToken(token) {
  return /^[A-Za-z0-9_./:=@%-]+$/.test(token) ? token : JSON.stringify(token);
}
function compactJsonPreview(value, maxWidth = MAX_COMMAND_WIDTH) {
  const serialized = stringifyCompact(value);
  return truncateOneLine(serialized ?? String(value), maxWidth);
}
function formatLineCount(lineCount) {
  return `${lineCount} line${lineCount === 1 ? "" : "s"}`;
}
function formatRequestedLineSummary(args) {
  const record = parseJsonRecord2(args);
  if (!record) {
    return null;
  }
  const startLine = readFirstNumber(record, "startLine");
  const endLine = readFirstNumber(record, "endLine");
  if (startLine !== null && endLine !== null && startLine > 0 && endLine >= startLine) {
    return startLine === endLine ? `line ${startLine}` : `lines ${startLine}-${endLine}`;
  }
  if (startLine !== null && startLine > 0) {
    return `from line ${startLine}`;
  }
  if (endLine !== null && endLine > 0) {
    return `through line ${endLine}`;
  }
  return null;
}
function isReadFileLikeToolName(toolName) {
  return toolName === "read_file";
}
function formatFileSize(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes >= 10 * 1024 ? 0 : 1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function extractMeaningfulLine(value) {
  if (typeof value !== "string") {
    if (isRecord3(value)) {
      return extractMeaningfulLine(
        readFirstString(value, "message", "error", "stderr", "stdout", "detail", "reason")
      );
    }
    return null;
  }
  const line = value.replace(/\r\n/g, "\n").split("\n").map((candidate) => candidate.trim()).find((candidate) => candidate.length > 0);
  return line ? truncateOneLine(line, MAX_PREVIEW_LINE_WIDTH) : null;
}
function summarizeShellInvocation(command, parameters) {
  if (/python(?:\d+(?:\.\d+)*)?$/.test(command) && parameters[0] === "-c") {
    const remainder = parameters.slice(2).map(formatToken);
    return truncateOneLine([command, "-c", JSON.stringify("..."), ...remainder].join(" "), MAX_COMMAND_WIDTH);
  }
  if (/node$/.test(command) && parameters[0] === "-e") {
    const remainder = parameters.slice(2).map(formatToken);
    return truncateOneLine([command, "-e", JSON.stringify("..."), ...remainder].join(" "), MAX_COMMAND_WIDTH);
  }
  return truncateOneLine([command, ...parameters.map(formatToken)].join(" "), MAX_COMMAND_WIDTH);
}
function summarizeShellToolCall(args) {
  const command = typeof args.command === "string" ? args.command : "shell";
  const parameters = Array.isArray(args.parameters) ? args.parameters.filter((value) => typeof value === "string") : [];
  return summarizeShellInvocation(command, parameters);
}
function summarizePathLikeCall(args, ...keys) {
  const value = readFirstString(args, ...keys);
  return value ? truncateOneLine(value, MAX_COMMAND_WIDTH) : compactJsonPreview(args);
}
function summarizePathExistsCall(args) {
  return summarizePathLikeCall(args, "path", "filePath");
}
function summarizeLoadSkillCall(args) {
  const skillId = readFirstString(args, "skillId", "id", "name");
  return skillId ? truncateOneLine(skillId, MAX_COMMAND_WIDTH) : compactJsonPreview(args);
}
function summarizeGenericCall(args) {
  const record = parseJsonRecord2(args);
  if (!record) {
    return typeof args === "undefined" ? "" : compactJsonPreview(args);
  }
  const value = readFirstString(record, "url", "path", "filePath", "query", "pattern", "glob");
  return value ? truncateOneLine(value, MAX_COMMAND_WIDTH) : compactJsonPreview(record);
}
function inferOk(record, fallback = true) {
  if (!record) {
    return fallback;
  }
  const ok = readFirstBoolean(record, "ok", "success");
  if (ok !== null) {
    return ok;
  }
  const exitCode = readFirstNumber(record, "exit_code", "exitCode", "code");
  if (exitCode !== null) {
    return exitCode === 0;
  }
  if (record.error !== void 0) {
    return false;
  }
  return fallback;
}
function countMatches(result) {
  if (Array.isArray(result)) {
    return result.length;
  }
  const record = parseJsonRecord2(result);
  if (!record) {
    return null;
  }
  for (const key of ["matches", "results", "files", "items", "entries"]) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value.length;
    }
  }
  return readFirstNumber(record, "count", "matchCount", "total");
}
function shellRecord(result) {
  const json = parseJsonRecord2(result);
  if (json || typeof result !== "string") return json;
  const match = /^status: (success|failed)\nexit_code: (null|-?\d+)\naborted: (true|false)\ntimed_out: (true|false)\ntruncated: (true|false)\nstdout:\n([\s\S]*)\nstderr:\n([\s\S]*)$/.exec(result);
  if (!match) return null;
  const [, status, code, aborted, timeout, truncated, stdout, stderr] = match;
  return {
    status,
    exit_code: code === "null" ? null : Number(code),
    aborted: aborted === "true",
    timed_out: timeout === "true",
    truncated: truncated === "true",
    stdout,
    stderr
  };
}
function verifiedNodeTests(args, record) {
  const call = parseJsonRecord2(args);
  return typeof call?.command === "string" && /(?:^|[\\/])node(?:\.exe)?$/iu.test(call.command) && Array.isArray(call.parameters) && call.parameters[0] === "--test" && typeof record?.stdout === "string" && !record.truncated && /^[#ℹ] pass [1-9]\d*$/mu.test(record.stdout) && /^[#ℹ] fail 0$/mu.test(record.stdout);
}
function summarizeShellToolResult(result, forcedDurationMs, args) {
  const record = shellRecord(result);
  const exit = readFirstNumber(record, "exit_code", "exitCode");
  const timeout = readFirstBoolean(record, "timed_out", "timedOut");
  const aborted = readFirstBoolean(record, "aborted");
  const ok = !timeout && !aborted && exit === 0 && record?.status !== "failed" && record?.ok !== false;
  const output = readFirstString(record, ...ok ? ["stdout", "stderr"] : ["stderr", "stdout", "error", "message"]);
  const status = timeout ? "timed out" : aborted ? "aborted" : exit !== null ? exit === 0 && !ok ? "failed" : "exit " + exit : record?.status === "failed" || record?.ok === false ? "failed" : "unknown exit status";
  return {
    name: "shell_cmd",
    ok,
    raw: result,
    testsPassed: ok && verifiedNodeTests(args, record),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: status + (record?.truncated === true ? " \xB7 output truncated" : ""),
    preview: previewLines(output ?? (typeof result === "string" && !record ? result : ""), MAX_PREVIEW_LINES)
  };
}
function summarizeSearchFilesResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const count = countMatches(result);
  return {
    name: "search_files",
    ok: inferOk(record, true),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: count === null ? "completed" : `${count} match${count === 1 ? "" : "es"}`,
    raw: result
  };
}
function summarizeReadFileResult(result, forcedDurationMs, callArgs, toolName = "read_file") {
  const record = parseJsonRecord2(result);
  const content = typeof result === "string" ? result : readFirstString(record, "content", "text", "result");
  const lineCount = content ? countLines(content) : null;
  return {
    name: toolName,
    ok: inferOk(record, true),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: formatRequestedLineSummary(callArgs) ?? (lineCount === null ? "completed" : formatLineCount(lineCount)),
    raw: result
  };
}
function summarizePathExistsResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  const exists = readFirstBoolean(record, "exists");
  const path7 = readFirstString(record, "path", "filePath");
  const type = readFirstString(record, "type", "kind");
  const preview = [
    path7 ? truncateOneLine(`path: ${path7}`, MAX_PREVIEW_LINE_WIDTH) : null,
    type ? `type: ${type}` : null
  ].filter((line) => line !== null);
  return {
    name: "path_exists",
    ok,
    durationMs,
    summary: exists === null ? ok ? "completed" : "failed" : String(exists),
    ...preview.length > 0 ? { preview } : {},
    raw: result
  };
}
function summarizeWriteFileResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  if (!inferOk(record, false)) {
    return {
      name: "write_file",
      ok: false,
      durationMs: forcedDurationMs,
      raw: result,
      summary: "write failed",
      preview: typeof result === "string" ? previewLines(result, 2) : void 0
    };
  }
  const bytes = readFirstNumber(record, "bytesWritten", "bytes", "size");
  return {
    name: "write_file",
    ok: inferOk(record, true),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: bytes === null ? "written" : `${formatFileSize(bytes)} written`,
    raw: result
  };
}
function summarizeListFilesResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const entryCount = countMatches(result) ?? readFirstNumber(record, "entryCount", "lineCount") ?? (typeof result === "string" ? countLines(result) : null);
  return {
    name: "list_files",
    ok: inferOk(record, true),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: entryCount === null ? "completed" : formatLineCount(entryCount),
    raw: result
  };
}
function summarizeCreateDirectoryResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const status = readFirstString(record, "status", "message");
  return {
    name: "create_directory",
    ok: inferOk(record, true),
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: status ? truncateOneLine(status, MAX_PREVIEW_LINE_WIDTH) : "completed",
    raw: result
  };
}
function summarizeApiRequestResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  const bodySaved = readFirstBoolean(record, "bodySaved") === true;
  const bodyFilePath = readFirstString(record, "bodyFilePath");
  if (ok && bodySaved && bodyFilePath) {
    return {
      name: "api_request",
      ok,
      durationMs,
      summary: `completed \xB7 saved to ${truncateOneLine(bodyFilePath, MAX_PREVIEW_LINE_WIDTH)}`,
      raw: result
    };
  }
  return summarizeGenericToolResult(result, "api_request", forcedDurationMs);
}
function summarizeApiRequestOutputPathFailure(result, forcedDurationMs, callArgs) {
  const record = parseJsonRecord2(result);
  const errorText = readFirstString(record, "error", "message", "detail");
  const args = parseJsonRecord2(callArgs);
  const outputFilePath = readFirstString(args, "outputFilePath");
  if (!errorText || !outputFilePath) {
    return null;
  }
  if (!/api_request outputFilePath must /i.test(errorText)) {
    return null;
  }
  return {
    name: "api_request",
    ok: false,
    durationMs: forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0,
    summary: `cannot save to: ${truncateOneLine(outputFilePath, MAX_PREVIEW_LINE_WIDTH)}`,
    raw: result
  };
}
function readDataField(result) {
  const record = parseJsonRecord2(result);
  return record?.data;
}
function summarizeResolveObjectResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  if (!ok) {
    return summarizeGenericToolResult(result, "resolve_object", forcedDurationMs);
  }
  const data = readDataField(result);
  const matches = Array.isArray(data) ? data.filter(isRecord3) : [];
  const first = matches[0];
  const displayName = readFirstString(first ?? null, "displayName");
  const canonicalPath = readFirstString(first ?? null, "canonicalPath");
  const preview = displayName || canonicalPath ? [truncateOneLine([displayName, canonicalPath].filter((value) => !!value).join(" \xB7 "), MAX_PREVIEW_LINE_WIDTH)] : void 0;
  return {
    name: "resolve_object",
    ok: true,
    durationMs,
    summary: `${matches.length} match${matches.length === 1 ? "" : "es"}`,
    preview,
    raw: result
  };
}
function summarizeSearchContentResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  if (Array.isArray(record?.matches)) {
    const hits = record.matches.filter((row) => !row.context);
    const first = hits[0];
    return {
      name: "search_content",
      ok: true,
      durationMs,
      raw: result,
      summary: hits.length + (hits.length === 1 ? " match" : " matches") + (record.truncated ? " \xB7 truncated" : ""),
      preview: first ? [truncateOneLine(first.path + ":" + first.line, MAX_PREVIEW_LINE_WIDTH)] : void 0
    };
  }
  if (!inferOk(record, false)) {
    return {
      name: "search_content",
      ok: false,
      durationMs,
      raw: result,
      summary: "search failed",
      preview: typeof result === "string" ? previewLines(result, 2) : void 0
    };
  }
  const data = readDataField(result);
  const matches = Array.isArray(data) ? data.filter(isRecord3) : [];
  const firstPath = readFirstString(matches[0] ?? null, "path");
  return {
    name: "search_content",
    ok: true,
    durationMs,
    summary: `${matches.length} match${matches.length === 1 ? "" : "es"}`,
    preview: firstPath ? [truncateOneLine(firstPath, MAX_PREVIEW_LINE_WIDTH)] : void 0,
    raw: result
  };
}
function summarizeListContentResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  if (!ok) {
    return summarizeGenericToolResult(result, "list_content", forcedDurationMs);
  }
  const data = readDataField(result);
  const entries = Array.isArray(data) ? data.filter(isRecord3) : [];
  const firstPath = readFirstString(entries[0] ?? null, "path");
  return {
    name: "list_content",
    ok: true,
    durationMs,
    summary: `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`,
    preview: firstPath ? [truncateOneLine(firstPath, MAX_PREVIEW_LINE_WIDTH)] : void 0,
    raw: result
  };
}
function summarizeReadContentResult(result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  if (!ok) {
    return summarizeGenericToolResult(result, "read_content", forcedDurationMs);
  }
  const data = parseJsonRecord2(readDataField(result));
  const contentType = readFirstString(data, "contentType") ?? "content";
  const contentEncoding = readFirstString(data, "contentEncoding") ?? "utf8";
  const path7 = readFirstString(data, "path");
  const content = readFirstString(data, "content");
  const sizeSummary = contentEncoding === "base64" ? "base64" : content === null ? null : formatLineCount(countLines(content));
  const summary = sizeSummary ? `${contentType} \xB7 ${sizeSummary}` : contentType;
  return {
    name: "read_content",
    ok: true,
    durationMs,
    summary,
    preview: path7 ? [`path: ${truncateOneLine(path7, MAX_PREVIEW_LINE_WIDTH - 6)}`] : void 0,
    raw: result
  };
}
function summarizeAiwContentMutationResult(toolName, result, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  if (!ok) {
    return summarizeGenericToolResult(result, toolName, forcedDurationMs);
  }
  const data = isRecord3(record?.data) ? record.data : null;
  const path7 = readFirstString(data, "path") ?? readFirstString(record, "path");
  const summary = toolName === "delete_content" ? "deleted" : toolName === "create_content" || readFirstBoolean(data, "created") === true ? "created" : "updated";
  return {
    name: toolName,
    ok: true,
    durationMs,
    summary: path7 ? `${summary} \xB7 ${truncateOneLine(path7, MAX_PREVIEW_LINE_WIDTH)}` : summary,
    raw: result
  };
}
function summarizeGenericToolResult(result, toolName, forcedDurationMs) {
  const record = parseJsonRecord2(result);
  const durationMs = forcedDurationMs ?? readFirstNumber(record, "duration_ms", "durationMs") ?? void 0;
  const ok = inferOk(record, true);
  const textPreview = typeof result === "string" ? result : readFirstString(record, "stdout", "stderr", "text", "content", "message", "result", "detail");
  if (!ok) {
    return {
      name: toolName,
      ok: false,
      durationMs,
      summary: extractMeaningfulLine(record?.error) ?? extractMeaningfulLine(textPreview) ?? "failed",
      preview: textPreview ? previewLines(textPreview, 3) : void 0,
      raw: result
    };
  }
  if (textPreview) {
    const lineCount = countLines(textPreview);
    return {
      name: toolName,
      ok: true,
      durationMs,
      summary: lineCount > 1 ? formatLineCount(lineCount) : truncateOneLine(textPreview, MAX_PREVIEW_LINE_WIDTH),
      preview: lineCount > 1 ? previewLines(textPreview, 3) : void 0,
      raw: result
    };
  }
  const status = readFirstString(record, "status", "message");
  return {
    name: toolName,
    ok,
    durationMs,
    summary: status ? truncateOneLine(status, MAX_PREVIEW_LINE_WIDTH) : ok ? "completed" : "failed",
    raw: result
  };
}
function summarizeLoadSkillResult(result, forcedDurationMs) {
  if (typeof result !== "string") {
    return summarizeGenericToolResult(result, "load_skill", forcedDurationMs);
  }
  const errorMatch = result.match(/<error>\s*([\s\S]*?)\s*<\/error>/);
  const errorSummary = errorMatch ? truncateOneLine(errorMatch[1].replace(/\s+/g, " ").trim(), MAX_PREVIEW_LINE_WIDTH) : null;
  const lineCount = countLines(result);
  return {
    name: "load_skill",
    ok: errorSummary === null,
    durationMs: forcedDurationMs,
    summary: errorSummary ?? (lineCount > 1 ? formatLineCount(lineCount) : truncateOneLine(result, MAX_PREVIEW_LINE_WIDTH)),
    raw: result
  };
}
function rawFieldLines(record) {
  return Object.entries(record).map(([key, value]) => {
    const serialized = stringifyCompact(value);
    return serialized ? `  ${key}: ${serialized}` : null;
  }).filter((line) => line !== null);
}
function formatRawCallPayload(toolName, args) {
  if (toolName === "shell_cmd" && isRecord3(args)) {
    const lines = [];
    if (typeof args.command === "string") {
      lines.push(`  command: ${JSON.stringify(args.command)}`);
    }
    if (Array.isArray(args.parameters)) {
      lines.push(`  args: ${JSON.stringify(args.parameters)}`);
    }
    for (const key of ["directory", "timeout", "output_format", "output_detail"]) {
      if (args[key] !== void 0) {
        const serialized = stringifyCompact(args[key]);
        if (serialized) {
          lines.push(`  ${key}: ${serialized}`);
        }
      }
    }
    return lines.length > 0 ? `
${lines.join("\n")}` : "";
  }
  if (isRecord3(args)) {
    const lines = rawFieldLines(args);
    return lines.length > 0 ? `
${lines.join("\n")}` : "";
  }
  if (typeof args === "string") {
    return `
  result: ${JSON.stringify(args)}`;
  }
  return "";
}
function formatRawResultPayload(result) {
  const record = parseJsonRecord2(result);
  if (record) {
    const lines = rawFieldLines(record);
    return lines.length > 0 ? `
${lines.join("\n")}` : "";
  }
  if (typeof result === "string") {
    return `
  result: ${JSON.stringify(result)}`;
  }
  return "";
}
function summarizeToolCall(toolName, args) {
  const record = parseJsonRecord2(args);
  if (toolName === "shell_cmd" && record) {
    return { name: toolName, summary: summarizeShellToolCall(record), args: record };
  }
  if (toolName === "load_skill" && record) {
    return { name: toolName, summary: summarizeLoadSkillCall(record), args: record };
  }
  if (toolName === "path_exists" && record) {
    return { name: toolName, summary: summarizePathExistsCall(record), args: record };
  }
  if ((toolName === "search_files" || toolName === "search_content") && record) {
    return { name: toolName, summary: summarizePathLikeCall(record, "query", "pattern", "glob", "includePattern"), args: record };
  }
  if (toolName === "list_files" && record) {
    return { name: toolName, summary: summarizePathLikeCall(record, "requestedPath", "path", "filePath"), args: record };
  }
  if (isReadFileLikeToolName(toolName) && record) {
    return { name: toolName, summary: summarizePathLikeCall(record, "filePath", "path"), args: record };
  }
  if ((toolName === "write_file" || toolName === "edit_file" || toolName === "create_directory") && record) {
    return { name: toolName, summary: summarizePathLikeCall(record, "filePath", "path"), args: record };
  }
  return { name: toolName, summary: summarizeGenericCall(args), args };
}
function summarizeToolResult(toolName, result, durationMs, callArgs) {
  if (toolName === "shell_cmd") {
    return summarizeShellToolResult(result, durationMs, callArgs);
  }
  if (toolName === "load_skill") {
    return summarizeLoadSkillResult(result, durationMs);
  }
  if (toolName === "search_files") {
    return summarizeSearchFilesResult(result, durationMs);
  }
  if (isReadFileLikeToolName(toolName)) {
    return summarizeReadFileResult(result, durationMs, callArgs, toolName);
  }
  if (toolName === "path_exists") {
    return summarizePathExistsResult(result, durationMs);
  }
  if (toolName === "edit_file") {
    const record = parseJsonRecord2(result);
    const ok = record?.ok === true;
    return {
      name: toolName,
      durationMs,
      raw: result,
      ok,
      summary: ok ? "updated at line " + record.startLine : "edit failed",
      preview: !ok && typeof result === "string" ? previewLines(result, 2) : void 0
    };
  }
  if (toolName === "write_file") {
    return summarizeWriteFileResult(result, durationMs);
  }
  if (toolName === "list_files") {
    return summarizeListFilesResult(result, durationMs);
  }
  if (toolName === "create_directory") {
    return summarizeCreateDirectoryResult(result, durationMs);
  }
  if (toolName === "api_request") {
    return summarizeApiRequestOutputPathFailure(result, durationMs, callArgs) ?? summarizeApiRequestResult(result, durationMs);
  }
  if (toolName === "resolve_object") {
    return summarizeResolveObjectResult(result, durationMs);
  }
  if (toolName === "search_content") {
    return summarizeSearchContentResult(result, durationMs);
  }
  if (toolName === "list_content") {
    return summarizeListContentResult(result, durationMs);
  }
  if (toolName === "read_content") {
    return summarizeReadContentResult(result, durationMs);
  }
  if (toolName === "write_content" || toolName === "create_content" || toolName === "delete_content") {
    return summarizeAiwContentMutationResult(toolName, result, durationMs);
  }
  return summarizeGenericToolResult(result, toolName, durationMs);
}
function escapeControls(value) {
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (ch) => JSON.stringify(ch).slice(1, -1) === ch ? "\\u{" + ch.codePointAt(0).toString(16) + "}" : JSON.stringify(ch).slice(1, -1));
}
function renderToolCall(view, mode) {
  if (mode === "debug") {
    return `
[tool.call] ${escapeControls(view.name)}${formatRawCallPayload(view.name, view.args)}`;
  }
  const lines = [`  \u21B3 ${view.name}${view.summary ? ` ${view.summary}` : ""}`];
  if (mode === "verbose" && typeof view.args !== "undefined") {
    lines.push(`    args: ${compactJsonPreview(view.args, MAX_VERBOSE_JSON_WIDTH)}`);
  }
  return `
${lines.map(escapeControls).join("\n")}`;
}
function renderToolResult(view, mode) {
  if (mode === "debug") {
    return `
[tool.result] ${escapeControls(view.name)}${formatRawResultPayload(view.raw)}
`;
  }
  const statusIcon = view.ok ? "\u2713" : "\u2717";
  const parts = [];
  if (typeof view.durationMs === "number" && Number.isFinite(view.durationMs)) {
    parts.push(`${Math.round(view.durationMs)}ms`);
  }
  parts.push(view.summary || (view.ok ? "completed" : "failed"));
  const lines = [`  ${statusIcon} ${view.name} ${parts.join(" \xB7 ")}`];
  for (const previewLine of view.preview ?? []) {
    lines.push(`    ${previewLine}`);
  }
  if (mode === "verbose" && typeof view.raw !== "undefined") {
    lines.push(`    raw: ${compactJsonPreview(view.raw, MAX_VERBOSE_JSON_WIDTH)}`);
  }
  return `
${lines.map(escapeControls).join("\n")}
`;
}
function formatToolCallDiagnostic(toolCall, mode = "default") {
  const view = summarizeToolCall(toolCall.name, toolCall.arguments);
  return renderToolCall(view, mode);
}
function formatTokenUsage(usage) {
  if (!usage || typeof usage !== "object") {
    return null;
  }
  const parts = [];
  if (typeof usage.inputTokens === "number" && Number.isFinite(usage.inputTokens)) {
    parts.push(`input=${usage.inputTokens}`);
  }
  if (typeof usage.outputTokens === "number" && Number.isFinite(usage.outputTokens)) {
    parts.push(`output=${usage.outputTokens}`);
  }
  if (typeof usage.totalTokens === "number" && Number.isFinite(usage.totalTokens)) {
    parts.push(`total=${usage.totalTokens}`);
  }
  return parts.length > 0 ? `tokens ${parts.join(" ")}` : null;
}
function formatModelResponseDiagnostic(response) {
  const parts = [];
  if (typeof response.stopKind === "string" && response.stopKind.trim()) {
    parts.push(`stopKind=${response.stopKind}`);
  }
  if (typeof response.providerStopReason === "string" && response.providerStopReason.trim()) {
    parts.push(`finish_reason=${response.providerStopReason}`);
  }
  const usage = formatTokenUsage(response.usage);
  if (usage) {
    parts.push(usage);
  }
  return parts.length > 0 ? `
  \u2713 model.response ${parts.join(" \xB7 ")}
` : "";
}

// cli/src/tool-approval-ui.ts
var APPROVE_TOKENS = /* @__PURE__ */ new Set(["y", "yes", "a", "approve"]);
var DENY_TOKENS = /* @__PURE__ */ new Set(["n", "no", "d", "deny", ""]);
function readToolApprovalName(request) {
  const toolName = String(request?.toolName ?? "").trim();
  return toolName || "unknown_tool";
}
function quoted(value) {
  return escapeControls(JSON.stringify(value));
}
function formatToolApprovalCheckpoint(request) {
  const tool = readToolApprovalName(request);
  const lines = ["", "Approve tool call: " + escapeControls(tool)];
  if (tool === "shell_cmd") {
    const args = request.arguments;
    const params = args.parameters ?? [];
    if (typeof args.command !== "string" || !Array.isArray(params) || params.some((p) => typeof p !== "string")) {
      throw new Error("Cannot preview command arguments");
    }
    const directory = typeof args.directory === "string" && args.directory.trim() ? args.directory : ".";
    lines.push(
      "  directory: " + quoted(path5.resolve(request.workspace ?? process.cwd(), directory)),
      "  argv: " + quoted([args.command.trim(), ...params])
    );
  } else if (tool === "edit_file" || tool === "write_file") {
    const file = request.filePreview;
    if (!file) throw new Error("Missing file preview");
    lines.push("  " + file.operation + " " + quoted(file.file) + " at line " + file.startLine);
    for (const [sign, rows] of [["-", file.removed], ["+", file.added]]) {
      if (rows.length > 200) throw new Error("Too many lines to approve. Request a smaller change.");
      for (const row of rows) lines.push(sign + " " + quoted(row));
    }
    if (!file.removed.length && !file.added.length) lines.push("  No text changes");
  } else {
    lines.push("  " + escapeControls(summarizeToolCall(tool, request.arguments).summary));
  }
  const preview = lines.join("\n") + "\n";
  if (preview.length > 16e3) throw new Error("Too large to approve. Request a smaller change.");
  return preview;
}
function createToolApprovalPromptText(request) {
  return `Approve ${escapeControls(readToolApprovalName(request))}? [y/N]: `;
}
function createCliApprovalGate(options) {
  return {
    async requestApproval(request) {
      const toolName = readToolApprovalName(request);
      if (isHumanInputToolName(toolName)) {
        return { decision: "approve" };
      }
      if (!options.prompt) {
        return {
          decision: "cancel",
          reason: "dismissed",
          message: `Tool execution denied: interactive approval is unavailable for ${toolName}.`
        };
      }
      options.beforePrompt?.();
      try {
        options.output.write(formatToolApprovalCheckpoint(request));
        while (true) {
          const rawAnswer = await options.prompt.question(createToolApprovalPromptText(request));
          const answer = rawAnswer.trim().toLowerCase();
          if (APPROVE_TOKENS.has(answer)) {
            return { decision: "approve" };
          }
          if (DENY_TOKENS.has(answer)) {
            return {
              decision: "cancel",
              reason: "rejected",
              message: `Tool execution denied by user: ${toolName}.`
            };
          }
          options.output.write("Answer y to approve or n to deny.\n");
        }
      } finally {
        options.afterPrompt?.();
      }
    }
  };
}

// cli/src/verbose-display.ts
var ANSI_GRAY = "\x1B[90m";
var ANSI_RESET = "\x1B[0m";
function writeTypeTransitionSeparator(output, previousType, nextType) {
  if (previousType && previousType !== nextType) {
    output.write("\n");
  }
}
function grayForTerminal(stderr, text) {
  return stderr.isTTY ? `${ANSI_GRAY}${text}${ANSI_RESET}` : text;
}
function stripLeadingLineBreaks(text) {
  return text.replace(/^\n+/, "");
}
function countLeadingLineBreaks(text) {
  return text.match(/^\n*/)?.[0].length ?? 0;
}
function countTrailingLineBreaks(text) {
  return text.match(/\n*$/)?.[0].length ?? 0;
}
function ensureLeadingLineBreaks(text, minimumCount) {
  return `${"\n".repeat(Math.max(0, minimumCount - countLeadingLineBreaks(text)))}${text}`;
}
function ensureTotalBoundaryLineBreaks(text, previousTrailingLineBreaks, minimumCount) {
  const leadingLineBreaks = countLeadingLineBreaks(text);
  const missingLineBreaks = Math.max(0, minimumCount - previousTrailingLineBreaks - leadingLineBreaks);
  return `${"\n".repeat(missingLineBreaks)}${text}`;
}
function isVerboseDiagnosticType(type) {
  return type === "warning" || type === "error" || type === "tool_call" || type === "tool_result" || type === "model_response";
}
function createVerboseDisplay({
  stdout,
  stderr,
  clearPending,
  enabled
}) {
  let lastVisibleOutputType = null;
  let lastVerboseDiagnosticTrailingLineBreaks = 0;
  let reasoningOpen = false;
  function beginReasoning(previousType) {
    if (reasoningOpen) {
      return;
    }
    clearPending?.();
    if (lastVisibleOutputType === "assistant_text") {
      stderr.write("\n\n");
    } else {
      writeTypeTransitionSeparator(stderr, previousType, "reasoning");
    }
    stderr.write(stderr.isTTY ? ANSI_GRAY : "");
    reasoningOpen = true;
    lastVisibleOutputType = "verbose_diagnostic";
    lastVerboseDiagnosticTrailingLineBreaks = 0;
  }
  function writeDiagnosticBlock(text, options = {}) {
    let separatedText = text;
    if (lastVisibleOutputType === "assistant_text") {
      separatedText = ensureLeadingLineBreaks(text, 2);
    } else if (options.separateFromVisibleOutput === true && lastVisibleOutputType !== null) {
      separatedText = ensureTotalBoundaryLineBreaks(text, lastVerboseDiagnosticTrailingLineBreaks, 2);
    }
    lastVerboseDiagnosticTrailingLineBreaks = countTrailingLineBreaks(separatedText);
    lastVisibleOutputType = "verbose_diagnostic";
    stderr.write(grayForTerminal(stderr, separatedText));
  }
  return {
    closeReasoning() {
      if (!reasoningOpen) {
        return false;
      }
      stderr.write(stderr.isTTY ? `${ANSI_RESET}

` : "\n\n");
      reasoningOpen = false;
      lastVisibleOutputType = "verbose_diagnostic";
      lastVerboseDiagnosticTrailingLineBreaks = 2;
      return true;
    },
    noteAssistantText(text) {
      if (text) {
        lastVisibleOutputType = "assistant_text";
      }
    },
    beforeAssistantText(currentDiagnosticType) {
      if (!enabled || lastVisibleOutputType !== "verbose_diagnostic" || !isVerboseDiagnosticType(currentDiagnosticType)) {
        return;
      }
      const missingLineBreaks = Math.max(0, 2 - lastVerboseDiagnosticTrailingLineBreaks);
      if (missingLineBreaks > 0) {
        stdout.write("\n".repeat(missingLineBreaks));
      }
      lastVerboseDiagnosticTrailingLineBreaks = 0;
    },
    writeReasoning(text, previousType) {
      beginReasoning(previousType);
      stderr.write(text);
    },
    writeDiagnostic(text, diagnosticType, options = {}) {
      const closedReasoning = this.closeReasoning();
      const outputText = closedReasoning ? stripLeadingLineBreaks(text) : text;
      writeDiagnosticBlock(outputText, {
        separateFromVisibleOutput: options.separateFromVisibleOutput === true || diagnosticType === "tool_call"
      });
    }
  };
}

// cli/src/turn-executor.ts
function shouldHoldPotentialHumanInputPrompt(text) {
  const normalized = text.replace(/\s+/g, " ").trimStart().toLowerCase();
  if (!normalized) {
    return false;
  }
  const promptPrefixes = [
    "please select",
    "select",
    "please choose",
    "choose",
    "reply with",
    "answer with"
  ];
  return promptPrefixes.some((prefix) => prefix.startsWith(normalized) || normalized.startsWith(prefix));
}
function normalizeStreamTraceUsage(value) {
  if (!value || typeof value !== "object") {
    return void 0;
  }
  const usage = value;
  const normalizedUsage = {};
  for (const key of ["inputTokens", "outputTokens", "totalTokens"]) {
    if (typeof usage[key] === "number" && Number.isFinite(usage[key])) {
      normalizedUsage[key] = usage[key];
    }
  }
  return Object.keys(normalizedUsage).length > 0 ? normalizedUsage : void 0;
}
function isToolContinuationModelResponse(response) {
  const stopKind = typeof response.stopKind === "string" ? response.stopKind.toLowerCase() : "";
  const finishReason = typeof response.providerStopReason === "string" ? response.providerStopReason.toLowerCase() : "";
  return stopKind.includes("tool") || finishReason.includes("tool");
}
function toolDisplayKey(toolEvent) {
  return typeof toolEvent.id === "string" && toolEvent.id.trim() ? toolEvent.id : `${String(toolEvent.name ?? "unknown_tool")}\0${String(toolEvent.arguments ?? "")}`;
}
async function resolveEffectiveAgentConfig(options = {}) {
  const persistedAgentConfig = loadPersistedRuntimeConfig();
  const baseAgentConfig = {
    ...persistedAgentConfig,
    ...options.optionAgentConfig ?? {}
  };
  return {
    ...baseAgentConfig,
    ...options.runtimeOverrides ?? {}
  };
}
function createTurnExecutor(options) {
  const builtInSystemPrompt = getBuiltInSystemPrompt();
  const stderr = options.io.stderr ?? process.stderr;
  return async function executeTurn({
    chat,
    message,
    approvalGate,
    abortSignal,
    onAssistantChunk,
    inputPrompt
  }) {
    const streamTraceEnabled = options.agentConfig.streamTrace === true;
    const streamTraceEvents = [];
    const pendingTextTraceEvents = [];
    const displayedVerboseToolCallIds = /* @__PURE__ */ new Set();
    let lastStreamType = null;
    let heldAssistantText = "";
    let previousPlan;
    const pendingDisplay = createPendingDisplay(options.io.stdout);
    const verboseDisplay = createVerboseDisplay({
      stdout: options.io.stdout,
      stderr,
      clearPending: () => pendingDisplay.clear(),
      enabled: options.verbose
    });
    const configuredPastMessages = options.agentConfig.pastMessages;
    const historyMessageLimit = typeof configuredPastMessages === "number" && Number.isInteger(configuredPastMessages) && configuredPastMessages >= 0 ? configuredPastMessages : void 0;
    function writeAssistantText(text) {
      pendingDisplay.writeText(text);
      verboseDisplay.noteAssistantText(text);
      void onAssistantChunk?.(text);
    }
    function flushHeldAssistantText() {
      if (!heldAssistantText) {
        return;
      }
      pendingDisplay.clear();
      verboseDisplay.beforeAssistantText(lastStreamType);
      writeAssistantText(heldAssistantText);
      heldAssistantText = "";
    }
    function annotatePendingTextTraceEvents(response) {
      if (pendingTextTraceEvents.length === 0) {
        return;
      }
      const stopKind = typeof response.stopKind === "string" && response.stopKind.trim() ? response.stopKind : void 0;
      const finishReason = typeof response.providerStopReason === "string" && response.providerStopReason.trim() ? response.providerStopReason : void 0;
      const usage = normalizeStreamTraceUsage(response.usage);
      for (const event of pendingTextTraceEvents) {
        if (stopKind) {
          event.stopKind = stopKind;
        }
        if (finishReason) {
          event.finishReason = finishReason;
        }
        if (usage) {
          event.usage = usage;
        }
      }
      pendingTextTraceEvents.length = 0;
    }
    const trackActivity = !options.streamOff && options.io.stdout.isTTY;
    let batch;
    let completed;
    let toolResults = 0;
    function showProgress(tool) {
      if (options.streamOff) return;
      const steps = previousPlan?.steps ?? [];
      const current = steps.findIndex((step) => step.status === "working");
      pendingDisplay.start({
        tool,
        tools: toolResults,
        completed,
        step: current >= 0 ? `Step ${current + 1}/${steps.length}` : void 0,
        verboseCall: options.verbose && stderr.isTTY && tool !== void 0
      });
    }
    const effectiveApprovalGate = approvalGate ?? createCliApprovalGate({
      prompt: inputPrompt,
      output: options.verbose ? stderr : options.io.stdout,
      beforePrompt: () => {
        flushHeldAssistantText();
        pendingDisplay.clear();
      },
      afterPrompt: () => {
        pendingDisplay.noteExternalOutput();
        showProgress();
      }
    });
    try {
      showProgress();
      const turnResult = await runChatTurn({
        chat,
        userMessage: message,
        stream: !options.streamOff,
        approvalGate: effectiveApprovalGate,
        abortSignal,
        onPlanUpdate: (plan) => {
          pendingDisplay.clear();
          const lines = [];
          if (plan.status !== previousPlan?.status) lines.push(PLAN_STATUS_LABELS[plan.status]);
          if (plan.reason && plan.reason !== previousPlan?.reason) lines.push(plan.reason);
          const reshaped = plan.steps.length !== previousPlan?.steps.length || plan.steps.some((step, index) => step.label !== previousPlan?.steps[index]?.label);
          plan.steps.forEach((step, index) => {
            const previous = previousPlan?.steps[index];
            if (!reshaped && step.status === previous?.status && step.detail === previous.detail) return;
            const detail = step.detail ? ` \xB7 ${step.detail}` : "";
            lines.push(`  ${index + 1}. ${step.label} [${STEP_STATUS_LABELS[step.status]}]${detail}`);
          });
          if (lines.length) stderr.write(`${lines.join("\n")}
`);
          previousPlan = plan;
          if (plan.status === "running") showProgress();
        },
        onStreamChunk: options.streamOff ? void 0 : async (chunk) => {
          const reasoningText = [
            chunk.reasoningContent,
            chunk.reasoning,
            chunk.reasoningText,
            chunk.thinking
          ].find((value) => typeof value === "string" && value.length > 0);
          const streamErrors = [
            ...Array.isArray(chunk.errors) ? chunk.errors : [],
            ...chunk.error ? [chunk.error] : []
          ];
          for (const warning of chunk.warnings ?? []) {
            const warningText = String(
              warning && typeof warning === "object" && "message" in warning ? warning.message : JSON.stringify(warning ?? null)
            );
            if (options.verbose) {
              pendingDisplay.clear();
              const diagnostic = `warning: ${warningText}
`;
              verboseDisplay.writeDiagnostic(diagnostic, "warning");
              showProgress();
            }
            if (streamTraceEnabled) {
              streamTraceEvents.push({
                type: "warning",
                text: warningText,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
            }
            lastStreamType = "warning";
          }
          for (const streamError of streamErrors) {
            const errorText = String(
              streamError && typeof streamError === "object" && "message" in streamError ? streamError.message : JSON.stringify(streamError ?? null)
            );
            if (options.verbose) {
              pendingDisplay.clear();
              const diagnostic = `error: ${errorText}
`;
              verboseDisplay.writeDiagnostic(diagnostic, "error");
              showProgress();
            }
            if (streamTraceEnabled) {
              streamTraceEvents.push({
                type: "error",
                text: errorText,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
            }
            lastStreamType = "error";
          }
          if (reasoningText) {
            if (options.verbose) {
              verboseDisplay.writeReasoning(reasoningText, lastStreamType);
              lastStreamType = "reasoning";
            }
            if (streamTraceEnabled) {
              streamTraceEvents.push({
                type: "reasoning",
                text: reasoningText,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
            }
            if (!options.verbose) {
              lastStreamType = "reasoning";
            }
          }
          if (chunk.content) {
            const closedReasoning = verboseDisplay.closeReasoning();
            if (!closedReasoning) {
              pendingDisplay.clear();
              verboseDisplay.beforeAssistantText(lastStreamType);
            }
            if (heldAssistantText || shouldHoldPotentialHumanInputPrompt(chunk.content)) {
              heldAssistantText += chunk.content;
            } else {
              writeAssistantText(chunk.content);
            }
            if (streamTraceEnabled) {
              const textTraceEvent = {
                type: "text",
                text: chunk.content,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              };
              streamTraceEvents.push(textTraceEvent);
              pendingTextTraceEvents.push(textTraceEvent);
            }
            lastStreamType = "text";
          }
        },
        onModelStart: () => {
          if (!batch) return;
          completed = batch;
          batch = void 0;
          showProgress();
        },
        onModelResponse: (response) => {
          if (streamTraceEnabled) {
            annotatePendingTextTraceEvents(response);
          }
          if (options.verbose) {
            const diagnostic = formatModelResponseDiagnostic(response);
            if (diagnostic) {
              pendingDisplay.clear();
              verboseDisplay.writeDiagnostic(diagnostic, "model_response");
              lastStreamType = "model_response";
            }
          }
          if (isToolContinuationModelResponse(response)) showProgress();
        },
        onToolCall: (toolCall) => {
          const humanInputRequest = parseHumanInputRequest(
            toolCall.name,
            toolCall.arguments,
            toolCall.id
          );
          const humanInputToolCall = isHumanInputToolName(toolCall.name);
          if (humanInputRequest) {
            heldAssistantText = "";
          } else {
            flushHeldAssistantText();
          }
          pendingDisplay.clear();
          if (options.verbose) {
            const displayKey = toolDisplayKey(toolCall);
            if (!displayedVerboseToolCallIds.has(displayKey)) {
              displayedVerboseToolCallIds.add(displayKey);
              const diagnostic = formatToolCallDiagnostic(toolCall);
              const displayDiagnostic = humanInputToolCall ? `${diagnostic}

` : diagnostic;
              verboseDisplay.writeDiagnostic(displayDiagnostic, "tool_call");
            }
          }
          if (streamTraceEnabled) {
            streamTraceEvents.push({
              type: "tool",
              text: toolCall.arguments ? `${toolCall.name} ${toolCall.arguments}` : toolCall.name,
              createdAt: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
          if (!humanInputToolCall) {
            completed = void 0;
            showProgress(toolCall.name);
          }
          lastStreamType = "tool_call";
        },
        onToolResult: (toolResult) => {
          if (!trackActivity && !options.verbose) return;
          const view = summarizeToolResult(toolResult.name, toolResult.result, toolResult.durationMs, toolResult.arguments);
          if (options.verbose) {
            const hadToolRow = pendingDisplay.clear() === "verbose-tool";
            const displayKey = toolDisplayKey(toolResult);
            if (!displayedVerboseToolCallIds.has(displayKey)) {
              displayedVerboseToolCallIds.add(displayKey);
              verboseDisplay.writeDiagnostic(formatToolCallDiagnostic(toolResult), "tool_call");
            }
            const diagnostic = renderToolResult(view, "default");
            verboseDisplay.writeDiagnostic(hadToolRow ? diagnostic.replace(/^\n/u, "") : diagnostic, "tool_result");
          }
          if (trackActivity && !isHumanInputToolName(toolResult.name)) {
            toolResults++;
            (batch ??= new CompletedActivity()).add(view);
          }
          showProgress();
          lastStreamType = "tool_result";
        },
        historyMessageLimit,
        humanInputAvailable: Boolean(inputPrompt),
        handleToolCall: async ({ toolCall, toolName, arguments: toolArguments }) => {
          const request = parseHumanInputRequest(toolName, toolArguments, toolCall.id);
          if (!request) {
            return { handled: false };
          }
          heldAssistantText = "";
          pendingDisplay.clear();
          const humanInputOutput = options.verbose ? stderr : options.io.stdout;
          const result = await collectHumanInputAnswer(request, inputPrompt, humanInputOutput);
          pendingDisplay.noteExternalOutput();
          showProgress();
          return {
            handled: true,
            result
          };
        },
        builtInSystemPrompt,
        workspaceSystemPrompt: options.workspaceSystemPrompt ?? options.projectSystemPrompt,
        projectSystemPrompt: options.projectSystemPrompt,
        skillInventory: options.skillInventory,
        agentConfig: options.agentConfig
      });
      verboseDisplay.closeReasoning();
      flushHeldAssistantText();
      const persistableMessages = selectPersistableMessages(turnResult.messages);
      await persistCompletedChat({
        chat,
        messages: persistableMessages
      });
      chat.messages = persistableMessages;
      assertCompletedChatTurn(turnResult);
      if (streamTraceEnabled) {
        await persistStreamTraceEvents({
          chat,
          streamTraceEvents
        });
      }
      if (turnResult.status === "cancelled") {
        pendingDisplay.clear();
        const cancellation = turnResult.cancellation;
        if (cancellation?.kind === "tool_approval" && cancellation.message) {
          stderr.write(escapeControls(cancellation.message) + "\n");
        }
      } else if (options.streamOff) {
        pendingDisplay.clear();
        verboseDisplay.beforeAssistantText(lastStreamType);
        options.io.stdout.write(`${turnResult.assistantText}
`);
      } else if (pendingDisplay.hasWrittenText()) {
        pendingDisplay.clear();
        options.io.stdout.write("\n");
      } else {
        pendingDisplay.clear();
      }
      return turnResult;
    } catch (error) {
      verboseDisplay.closeReasoning();
      pendingDisplay.clear();
      if (streamTraceEnabled) {
        const errorText = error instanceof Error ? error.message : String(error);
        streamTraceEvents.push({
          type: "error",
          text: errorText,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        await persistStreamTraceEvents({
          chat,
          streamTraceEvents
        });
      }
      throw error;
    }
  };
}

// cli/src/agent-cli.ts
function readMessageContent(message) {
  if (!message || typeof message !== "object" || !("content" in message)) {
    return "";
  }
  const content = message.content;
  return typeof content === "string" ? content : "";
}
function findLastAssistantText(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || typeof message !== "object" || message.role !== "assistant") {
      continue;
    }
    const content = readMessageContent(message);
    if (content.trim()) {
      return content;
    }
  }
  return "";
}
function asksForNumberedOptionReply(text) {
  const normalized = text.replace(/\s+/g, " ").toLowerCase();
  return [
    "please select",
    "select one",
    "choose one",
    "reply with the exact",
    "reply with exact",
    "exact pattern name",
    "select a number"
  ].some((phrase) => normalized.includes(phrase));
}
function extractNumberedOptionLabel(rawOptionText) {
  const optionText = rawOptionText.trim();
  const formattedLabel = optionText.match(/^(?:\*\*([^*]+)\*\*|`([^`]+)`)/);
  if (formattedLabel) {
    return String(formattedLabel[1] ?? formattedLabel[2] ?? "").trim();
  }
  const separatedLabel = optionText.match(/^(.+?)(?:\s+[\u2013\u2014-]\s+|\s*:\s+|\s+\(|$)/);
  return String(separatedLabel?.[1] ?? optionText).trim().replace(/^\*\*|\*\*$/g, "").replace(/^`|`$/g, "");
}
function extractNumberedOptionReply(text, selectedNumber) {
  if (!asksForNumberedOptionReply(text)) {
    return null;
  }
  const optionLinePattern = /^\s*(\d+)[.)]\s+(.+?)\s*$/gm;
  let match;
  while ((match = optionLinePattern.exec(text)) !== null) {
    const optionNumber = Number(match[1]);
    if (optionNumber !== selectedNumber) {
      continue;
    }
    const label = extractNumberedOptionLabel(match[2] ?? "");
    return label || null;
  }
  return null;
}
function normalizeNumberedOptionReply(chat, input) {
  const trimmedInput = input.trim();
  if (!/^[1-9]\d*$/.test(trimmedInput)) {
    return input;
  }
  const assistantText = findLastAssistantText(chat.messages ?? []);
  const selectedOption = extractNumberedOptionReply(assistantText, Number(trimmedInput));
  return selectedOption ?? input;
}
function usageText() {
  return [
    "Usage: agent-cli [--workspace <path>] [--new-chat | --chat-id <chat-id>] [--verbose] [--stream-off] [runtime options] <message>",
    "",
    "  --new-chat creates a chat and prints chat_id=<id> to stderr.",
    "",
    "Runtime options override environment settings for this run:",
    "  --provider <name>                 --model <name>",
    "  --provider chatgpt                Use ChatGPT sign-in from codex login",
    "  --provider claude-code            Use claude auth login --claudeai (anthropic uses an API key)",
    "  chatgpt and claude-code           Omit --temperature and --max-tokens",
    "  --base-url <url>                  API root for openai-compatible or ollama",
    "  --temperature <number>            --max-tokens <number>",
    "  --context-budget <tokens>         Estimated message budget (default 32000)",
    "  --tool-permission <auto|ask|read> --reasoning-effort <level>",
    "  --past-messages <count>           --stream-trace <true|false>",
    "  --web-search <true|false|low|medium|high>",
    "  --workspace <path>",
    "",
    "Examples:",
    '  agent-cli --new-chat "Map my next financial move"',
    '  agent-cli --chat-id "$CHAT_ID" "Follow-up message"',
    '  agent-cli "What should I do first?"',
    '  agent-cli --verbose "What should I do first?"',
    '  agent-cli --stream-off "What should I do first?"',
    '  agent-cli --workspace /path/to/workspace "Summarize this repo"',
    '  agent-cli --provider chatgpt "Inspect the failing tests"',
    '  agent-cli --provider claude-code "Inspect the failing tests"',
    '  agent-cli --provider ollama --model my-model --base-url http://localhost:11434/v1 "Hello"',
    '  agent-cli --provider google --model gemini-2.5-pro "Summarize this repo"'
  ].join("\n");
}
function startupText(cwd = WORKSPACE_ROOT, runtimeSettings, scopedSkills) {
  const lines = [
    `Agent CLI starting in ${cwd}`
  ];
  if (runtimeSettings) {
    lines.push(runtimeSelectionText(runtimeSettings));
  }
  if (scopedSkills) {
    const skillText = skillStartupText(scopedSkills);
    if (skillText) {
      lines.push(skillText);
    }
  }
  return lines.join("\n");
}
function runtimeSelectionText(runtimeSettings) {
  return `Runtime: provider=${runtimeSettings.provider}, model=${runtimeSettings.model}`;
}
function formatSkillIds(skills) {
  return skills.map((skill) => skill.skillId).sort((left, right) => left.localeCompare(right)).join(", ");
}
function skillStartupText(scopedSkills) {
  const scopeLines = [
    scopedSkills.user.length > 0 ? `  user: ${formatSkillIds(scopedSkills.user)}` : "",
    scopedSkills.project.length > 0 ? `  project: ${formatSkillIds(scopedSkills.project)}` : ""
  ].filter(Boolean);
  if (scopeLines.length === 0) {
    return "";
  }
  return [
    "Skills available:",
    ...scopeLines
  ].join("\n");
}
function createDefaultInteractivePrompt() {
  return createInterface({
    input: process.stdin,
    output: process.stdout
  });
}
function isCliEntrypoint(argvPath = process.argv[1], moduleUrl = import.meta.url) {
  if (!argvPath) {
    return false;
  }
  try {
    return realpathSync(argvPath) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return pathToFileURL(path6.resolve(argvPath)).href === moduleUrl;
  }
}
function parseArguments(argv) {
  let newChat = false;
  let chatId;
  let streamOff = false;
  let help = false;
  let verbose = false;
  let workspaceRoot;
  const messageParts = [];
  const runtimeOverrides = {};
  const normalizeFlagName = (rawValue) => rawValue.trim().toLowerCase();
  const readFlagValue = (values, index, inlineValue, flagName, options = {}) => {
    if (inlineValue !== void 0) {
      return {
        nextIndex: index,
        value: inlineValue
      };
    }
    const nextValue = values[index + 1];
    if (typeof nextValue === "string" && !nextValue.startsWith("--")) {
      return {
        nextIndex: index + 1,
        value: nextValue
      };
    }
    if (options.allowBareTrue) {
      return {
        nextIndex: index,
        value: true
      };
    }
    throw new Error(`Missing value for flag: --${flagName}`);
  };
  const readOptionalFlagValue = (values, index, inlineValue, explicitValues) => {
    if (inlineValue !== void 0) {
      return {
        nextIndex: index,
        value: inlineValue
      };
    }
    const nextValue = values[index + 1];
    const normalizedNextValue = typeof nextValue === "string" ? nextValue.trim().toLowerCase() : "";
    if (explicitValues.includes(normalizedNextValue)) {
      return {
        nextIndex: index + 1,
        value: nextValue
      };
    }
    return {
      nextIndex: index,
      value: true
    };
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") {
      messageParts.push(...argv.slice(index + 1));
      break;
    }
    if (arg === "--new-chat") {
      newChat = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    if (arg === "--verbose" || arg === "-v") {
      verbose = true;
      continue;
    }
    if (arg === "--stream-off") {
      streamOff = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const flagBody = arg.slice(2);
      const equalsIndex = flagBody.indexOf("=");
      const rawFlagName = equalsIndex >= 0 ? flagBody.slice(0, equalsIndex) : flagBody;
      const inlineValue = equalsIndex >= 0 ? flagBody.slice(equalsIndex + 1) : void 0;
      const flagName = normalizeFlagName(rawFlagName);
      if (flagName === "chat-id") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        chatId = String(result.value).trim();
        index = result.nextIndex;
        continue;
      }
      if (flagName === "provider" || flagName === "base-url" || flagName === "model") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides[flagName] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "workspace") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        workspaceRoot = String(result.value);
        index = result.nextIndex;
        continue;
      }
      if (flagName === "temperature") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides.temperature = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "context-budget") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides["context-budget"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "max-tokens" || flagName === "max-output-tokens") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides["max-tokens"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "tool-permission" || flagName === "permission" || flagName === "permissions") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides["tool-permission"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "reasoning-effort" || flagName === "reasoning") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides["reasoning-effort"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "past-messages" || flagName === "history-messages") {
        const result = readFlagValue(argv, index, inlineValue, flagName);
        runtimeOverrides["past-messages"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "stream-trace") {
        const result = readOptionalFlagValue(argv, index, inlineValue, ["true", "false"]);
        runtimeOverrides["stream-trace"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "no-stream-trace") {
        runtimeOverrides["stream-trace"] = false;
        continue;
      }
      if (flagName === "web-search") {
        const result = readOptionalFlagValue(argv, index, inlineValue, ["true", "false", "low", "medium", "high"]);
        runtimeOverrides["web-search"] = result.value;
        index = result.nextIndex;
        continue;
      }
      if (flagName === "no-web-search") {
        runtimeOverrides["web-search"] = false;
        continue;
      }
      throw new Error(`Unknown flag: ${arg}`);
    }
    messageParts.push(arg);
  }
  const message = messageParts.join(" ").trim();
  if (chatId !== void 0 && !help) {
    if (newChat) {
      throw new Error("Cannot combine --chat-id with --new-chat.");
    }
    if (!chatId) {
      throw new Error("Missing value for flag: --chat-id");
    }
    if (!message) {
      throw new Error("--chat-id requires a follow-up message.");
    }
  }
  return {
    help,
    newChat,
    ...chatId !== void 0 ? { chatId } : {},
    ...workspaceRoot !== void 0 ? { workspaceRoot } : {},
    runtimeOverrides: normalizeAgentConfig(runtimeOverrides),
    streamOff,
    verbose,
    message
  };
}
function formatChatListItem(chat) {
  const marker = chat.isCurrent ? "*" : " ";
  const timestamp = String(chat.updatedAt || chat.createdAt || "").trim();
  const messageCount = Number.isFinite(chat.messageCount) ? Number(chat.messageCount) : 0;
  return `${marker} ${chat.id} (${messageCount} messages)${timestamp ? ` updated ${timestamp}` : ""}`;
}
function isInteractiveExitError(error) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return code === "ERR_USE_AFTER_CLOSE" || code === "ABORT_ERR";
}
async function runInteractiveSession({
  prompt,
  executeTurn,
  initialChat,
  io
}) {
  const stderr = io.stderr ?? process.stderr;
  let chat = initialChat;
  io.stdout.write("Agent CLI interactive mode. Commands: /new, /clear, /chats, /use <chatId>, /exit\n\n");
  try {
    while (true) {
      let input = "";
      try {
        input = (await prompt.question("> ")).trim();
      } catch (error) {
        if (isInteractiveExitError(error)) {
          io.stdout.write("\n");
          break;
        }
        throw error;
      }
      if (!input) {
        continue;
      }
      if (input === "/exit" || input === "/quit") {
        break;
      }
      if (input === "/new") {
        chat = await createPersistedChat();
        io.stdout.write(`new chat ${chat.id}

`);
        continue;
      }
      if (input === "/clear") {
        chat = await persistCompletedChat({
          chat,
          messages: []
        });
        await clearPersistedChatEvents(chat);
        io.stdout.write("history cleared\n\n");
        continue;
      }
      if (input === "/chats") {
        const chats = await listPersistedChats();
        if (chats.length === 0) {
          io.stdout.write("no chats\n\n");
          continue;
        }
        io.stdout.write(`${chats.map(formatChatListItem).join("\n")}

`);
        continue;
      }
      if (input.startsWith("/use ")) {
        const chatId = input.slice("/use ".length).trim();
        try {
          chat = await setCurrentChat(chatId);
          io.stdout.write(`selected chat ${chat.id}

`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          stderr.write(`command failed: ${message}

`);
        }
        continue;
      }
      if (input.startsWith("/")) {
        stderr.write(`unknown command: ${input}

`);
        continue;
      }
      const normalizedInput = normalizeNumberedOptionReply(chat, input);
      try {
        await executeTurn({
          chat,
          message: normalizedInput,
          inputPrompt: prompt
        });
        io.stdout.write("\n");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        stderr.write(`request failed: ${message}

`);
      }
    }
  } finally {
    prompt.close?.();
  }
  return null;
}
async function main(argv = process.argv.slice(2), io = { stdout: process.stdout, stderr: process.stderr }, options = {}) {
  const {
    help,
    newChat,
    chatId,
    workspaceRoot,
    runtimeOverrides,
    streamOff,
    verbose,
    message
  } = parseArguments(argv);
  prepareWorkspaceEnvironment(workspaceRoot);
  await ensureWorkspaceStorage();
  if (help) {
    io.stdout.write(`${usageText()}
`);
    return null;
  }
  const agentSetupPrompt = options.interactivePrompt;
  let agentSetupPromptPassedToInteractive = false;
  const agentConfig = await resolveEffectiveAgentConfig({
    optionAgentConfig: options.agentConfig,
    runtimeOverrides
  });
  const runtimeSelection = resolveRuntimeSelection(process.env, agentConfig);
  const effectiveStreamOff = streamOff || agentConfig.stream === false;
  const [workspaceSystemPrompt, scopedSkillInventory] = await Promise.all([
    loadWorkspaceSystemPrompt(),
    loadSkillInventoryByScope()
  ]);
  const chat = chatId !== void 0 ? await loadChatById(chatId) : await loadRequestedChat({ newChat });
  const stderr = io.stderr ?? process.stderr;
  if (newChat) {
    stderr.write(`chat_id=${chat.id}
`);
  }
  const skillInventory = flattenSkillInventoryByPrecedence(scopedSkillInventory);
  if (options.startupDiagnostics) {
    stderr.write(
      `${startupText(
        WORKSPACE_ROOT,
        runtimeSelection,
        scopedSkillInventory
      )}
`
    );
  }
  const executeTurn = createTurnExecutor({
    io,
    verbose,
    streamOff: effectiveStreamOff,
    agentConfig,
    workspaceSystemPrompt,
    skillInventory
  });
  if (!message) {
    agentSetupPromptPassedToInteractive = Boolean(agentSetupPrompt);
    return await runInteractiveSession({
      prompt: agentSetupPrompt ?? createDefaultInteractivePrompt(),
      executeTurn,
      initialChat: chat,
      io
    });
  }
  const oneShotInputPrompt = options.interactivePrompt ?? agentSetupPrompt ?? (process.stdin.isTTY ? createDefaultInteractivePrompt() : void 0);
  const createdOneShotInputPrompt = !options.interactivePrompt && !agentSetupPrompt ? oneShotInputPrompt : void 0;
  try {
    return await executeTurn({
      chat,
      message: normalizeNumberedOptionReply(chat, message),
      inputPrompt: oneShotInputPrompt
    });
  } finally {
    createdOneShotInputPrompt?.close?.();
    if (!options.interactivePrompt && !agentSetupPromptPassedToInteractive) {
      agentSetupPrompt?.close?.();
    }
  }
}
async function runCli(argv = process.argv.slice(2), io = { stdout: process.stdout, stderr: process.stderr }) {
  try {
    const parsed = parseArguments(argv);
    prepareWorkspaceEnvironment(parsed.workspaceRoot);
    await ensureWorkspaceStorage();
    await main(argv, io, { startupDiagnostics: !parsed.help });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr.write(`${message.trim()}
`);
    process.exitCode = 1;
  }
}
if (isCliEntrypoint()) {
  await runCli();
}
export {
  isCliEntrypoint,
  main,
  normalizeNumberedOptionReply,
  parseArguments,
  runCli,
  runtimeSelectionText,
  skillStartupText,
  startupText,
  usageText
};
