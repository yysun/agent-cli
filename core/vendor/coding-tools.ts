/**
 * Opt-in workspace tools for extraTools. Kept self-contained for the Agent CLI trial.
 * Only trusted hosts choose the workspace and PATH. No model-supplied command or flags.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

type Args = Record<string, unknown>;
type Context = { workingDirectory?: string; toolPermission?: string; abortSignal?: AbortSignal };
const maxBytes = 1024 * 1024;
const run = promisify(execFile);

function required(value: unknown, label: string) {
  if (typeof value !== 'string' || !value || value.includes('\0') || Buffer.from(value).toString() !== value) throw new Error(`Invalid ${label}`);
  return value;
}

// Resolve before switching cwd. A repository-local executable must never run in read mode.
async function ripgrep(root: string) {
  for (const folder of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(folder)) continue;
    const candidate = path.join(folder, process.platform === 'win32' ? 'rg.exe' : 'rg');
    try {
      const real = await fs.realpath(candidate);
      if (inside(root, real)) continue;
      await fs.access(real, constants.X_OK);
      return real;
    } catch { /* Try the next PATH entry. */ }
  }
  throw new Error('search_content requires ripgrep (rg) on PATH outside the workspace');
}

function inside(root: string, target: string) {
  const rel = path.relative(root, target);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

async function search(args: Args, context: Context = {}) {
  const pattern = required(args.pattern, 'pattern');
  const lines = args.contextLines ?? 0;
  if (typeof lines !== 'number' || !Number.isInteger(lines) || lines < 0 || lines > 5) {
    throw new Error('contextLines must be an integer from 0 to 5');
  }
  const cwd = await fs.realpath(required(context.workingDirectory, 'workingDirectory'));
  const flags = ['--no-config', '--json', '--no-require-git', '--no-ignore-global', '--no-ignore-parent',
    '--max-filesize', '1M', '--sort', 'path', '--context', String(lines),
    '--glob', '!.*', '--glob', '!{node_modules,dist,build,coverage,target,.git}/'];
  // A positive --glob would override ignore rules.
  const include = args.include === undefined ? '' : required(args.include, 'include').replace(/^\.\//, '');
  const scoped = include.includes('/');
  if (scoped && !path.posix.matchesGlob) throw new Error('Directory globs require Node 22.5 or newer');
  // ripgrep types only match basenames. Check directory patterns on the relative path as well.
  if (include) flags.push('--type-add', 'coding:' + path.posix.basename(include), '--type', 'coding');
  if (args.regex !== true) flags.push('--fixed-strings');
  let output: string;
  try {
    const result = await run(await ripgrep(cwd), [...flags, '--', pattern, '.'], {
      cwd, encoding: 'utf8', signal: context.abortSignal, timeout: 10000, maxBuffer: 4 * maxBytes,
    });
    output = result.stdout;
  } catch (error) {
    const failure = error as { code?: string | number; stderr?: string };
    if (failure.code === 1) return { ok: true, matches: [], truncated: false };
    if (failure.code === 'ENOENT') throw new Error('search_content requires ripgrep (rg) on PATH');
    if (failure.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('Too many search results. Narrow the pattern or include glob.');
    if (failure.stderr) throw new Error(failure.stderr.slice(0, 512));
    throw error;
  }
  type Row = { path: string; line: number; text: string; context: boolean };
  const matches: Row[] = [];
  let pending: Row[] = [];
  let clipped = false;
  for (const line of output.split('\n')) {
    if (!line) continue;
    const { type, data } = JSON.parse(line);
    if (type === 'begin') pending = [];
    if (type === 'end' && data.binary_offset == null) {
      matches.push(...pending);
      if (matches.length > 100) break;
    }
    if ((type === 'match' || type === 'context') && data.path.text && data.lines.text && pending.length <= 100) {
      const relative = data.path.text.replace(/^\.\//, '').split(path.sep).join('/');
      if (scoped && !path.posix.matchesGlob(relative, include)) continue;
      const text = data.lines.text.replace(/\r?\n$/, '');
      if (text.length > 500) clipped = true;
      pending.push({ path: relative, line: data.line_number,
        text: text.slice(0, 500), context: type === 'context' });
    }
  }
  return { ok: true, matches: matches.slice(0, 100), truncated: clipped || matches.length > 100 };
}

/** Resolve each component without following links, including when previewing a new file. */
export async function workspaceFile(root: string, filePath: unknown) {
  const base = path.resolve(required(root, 'workingDirectory'));
  const name = required(filePath, 'filePath');
  if (name.trim() !== name) throw new Error('Refusing an ambiguous file path with surrounding whitespace');
  const relative = path.relative(base, path.resolve(base, name));
  if (!relative || !inside(base, path.resolve(base, name))) {
    throw new Error('Expected a file inside the workspace');
  }
  let target = await fs.realpath(base);
  let stat;
  for (const component of relative.split(path.sep)) {
    target = path.join(target, component);
    stat = await fs.lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (stat && stat.isSymbolicLink()) throw new Error('Refusing a symlink in the file path');
  }
  if (!stat) return { target, relative, content: null, mode: 0 };
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes) throw new Error('Expected a regular, single-link text file up to 1 MiB');
  const file = await fs.open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const bytes = await file.readFile();
    if (bytes.includes(0)) throw new Error('Cannot edit binary content');
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return { target, relative, content, mode: stat.mode & 0o777 };
  } finally {
    await file.close();
  }
}

export function replacement(content: string | null, args: Args) {
  if (content === null) throw new Error('Read the existing file before editing');
  const oldText = required(args.oldText, 'oldText');
  const next = args.newText;
  if (typeof next !== 'string' || next.includes('\0') || Buffer.from(next).toString() !== next || oldText === next) {
    throw new Error('Expected different, valid UTF-8 replacement text');
  }
  const offset = content.indexOf(oldText);
  if (offset < 0) throw new Error('No exact match. Read the current file and retry.');
  if (content.indexOf(oldText, offset + 1) >= 0) throw new Error('Ambiguous match. Include more surrounding text.');
  const prefix = content.slice(0, offset);
  const updated = prefix + next + content.slice(offset + oldText.length);
  if (Buffer.byteLength(updated) > maxBytes) throw new Error('Edit exceeds 1 MiB');
  const startLine = prefix.split('\n').length;
  const lastLine = (text: string) => startLine + text.replace(/\n$/, '').split('\n').length - 1;
  return { updated, startLine, oldEndLine: lastLine(oldText), newEndLine: lastLine(next),
    diff: { removed: oldText, added: next } };
}

const editing = new Set<string>();
async function edit(args: Args, context: Context = {}) {
  if (context.toolPermission !== 'auto') throw new Error('edit_file requires write permission');
  const root = required(context.workingDirectory, 'workingDirectory');
  const { target, relative, content, mode } = await workspaceFile(root, args.filePath);
  const { updated, ...change } = replacement(content, args);
  const temp = path.join(path.dirname(target), '.edit-' + randomUUID());
  if (editing.has(target)) throw new Error('Concurrent edit. Read the file and retry.');
  editing.add(target);
  let created = false;
  try {
    context.abortSignal?.throwIfAborted();
    const file = await fs.open(temp, 'wx', 0o600);
    created = true;
    try {
      await file.writeFile(updated, { signal: context.abortSignal });
      await file.chmod(mode);
    } finally {
      await file.close();
    }
    const current = await workspaceFile(root, args.filePath);
    if (current.content !== content || current.mode !== mode || current.target !== target) {
      throw new Error('File changed during edit. Read the current file and retry.');
    }
    context.abortSignal?.throwIfAborted();
    await fs.rename(temp, target);
    created = false;
    return { ok: true, filePath: relative, ...change };
  } finally {
    editing.delete(target);
    if (created) await fs.unlink(temp);
  }
}

export function codingTools() {
  return [{
    name: 'search_content', evidenceKind: 'read' as const,
    description: 'Find literal text or a ripgrep regex in workspace source. Returns up to 100 numbered match/context lines. Skips ignored, hidden, generated and dependency files and files over 1 MiB.',
    parameters: { type: 'object', required: ['pattern'], additionalProperties: false, properties: {
      pattern: { type: 'string' }, regex: { type: 'boolean' },
      include: { type: 'string', description: 'File glob such as **/*.ts' },
      contextLines: { type: 'integer', minimum: 0, maximum: 5 },
    } },
    execute: search,
  }, {
    name: 'edit_file', evidenceKind: 'write' as const,
    description: 'Replace exactly one literal oldText in an existing UTF-8 workspace file up to 1 MiB. Include enough context for a unique match. Use an empty newText to delete.',
    parameters: { type: 'object', required: ['filePath', 'oldText', 'newText'], additionalProperties: false, properties: {
      filePath: { type: 'string' }, oldText: { type: 'string' }, newText: { type: 'string' },
    } },
    execute: edit,
  }];
}
