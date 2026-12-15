/**
 * Keep only counts for one completed batch. Labels are fixed and count tool
 * operations, since multiple reads or edits can target the same file.
 */
import type { ToolResultView } from './tool-trace-renderer.js';

function category(name: string): string {
  switch (name) {
    case 'read_file': return 'file read';
    case 'write_file': return 'file write';
    case 'edit_file': return 'edit';
    case 'search_content':
    case 'search_files': return 'search';
    case 'list_files': return 'listing';
    case 'shell_cmd': return 'command';
    case 'load_skill': return 'skill load';
    default: return 'tool';
  }
}

function colored(label: string, ok: boolean): string {
  return (ok ? '\u001b[32m✓ ' : '\u001b[31m✗ ') + label + '\u001b[0m';
}

export class CompletedActivity {
  private readonly groups = new Map<string, { action: string; ok: boolean; count: number }>();
  private failed = 0;
  private passed = 0;

  add(view: ToolResultView): void {
    const ok = view.ok && !(typeof view.raw === 'string' && view.raw.startsWith('Error:'));
    const action = ok && view.testsPassed ? 'test run' : category(view.name);
    const key = action + ok;
    const group = this.groups.get(key) ?? { action, ok, count: 0 };
    group.count++;
    this.groups.set(key, group);
    if (ok) this.passed++;
    else this.failed++;
  }

  format(width: number): string {
    const parts = [];
    let length = 0;
    for (const { action, ok, count } of this.groups.values()) {
      const plural = count === 1 ? '' : action === 'search' ? 'es' : 's';
      let label = count + ' ' + action + plural;
      if (!ok) label += ' failed';
      else if (action === 'test run') label = count === 1 ? 'Tests passed' : label + ' passed';
      else if (action === 'command') label += ' succeeded';
      length += label.length + 2 + (parts.length ? 3 : 0);
      parts.push(colored(label, ok));
    }
    if (length <= width) return parts.join(' · ');

    // Condense whole groups, never slice ANSI codes or hide a failure behind successes.
    const failures = this.failed + ' failed';
    const successes = this.passed + ' done';
    if (this.failed && this.passed && failures.length + successes.length + 7 <= width) {
      return colored(successes, true) + ' · ' + colored(failures, false);
    }
    const label = this.failed ? failures : successes;
    if (label.length + 2 <= width) return colored(label, !this.failed);
    const count = String(this.failed || this.passed);
    return count.length + 2 <= width ? colored(count, !this.failed) : '';
  }
}
