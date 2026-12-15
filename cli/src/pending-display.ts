/**
 * Own the live row and optional completed batch above it. Keep the clock across pauses,
 * but never redraw while another writer owns the line. Only fixed labels and
 * counts belong here, since tool arguments and plan text are untrusted.
 */
import type { CompletedActivity } from './completed-activity.js';
import type { WritableSink } from './terminal-io.js';

const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
const erase = '\r\u001b[2K';

function activity(tool?: string): string {
  switch (tool) {
    case undefined: return 'Waiting for model';
    case 'shell_cmd': return 'Running command';
    case 'list_files': return 'Listing files';
    case 'search_files':
    case 'search_content': return 'Searching files';
    case 'read_file': return 'Reading file';
    case 'edit_file': return 'Editing file';
    case 'write_file': return 'Writing file';
    case 'create_directory': return 'Creating directory';
    case 'load_skill': return 'Loading skill';
    default: return 'Running tool';
  }
}

interface Progress {
  tool?: string;
  tools: number;
  step?: string;
  verboseCall?: boolean;
  completed?: CompletedActivity;
}

export function createPendingDisplay(output: WritableSink) {
  const started = performance.now();
  let interval: NodeJS.Timeout | undefined;
  let visible: 'status' | 'verbose-tool' | 'summary' | undefined;
  let wroteText = false;
  let cursorAtLineStart = true;

  function eraseFrame() {
    const previous = visible;
    if (previous) {
      output.write(previous === 'summary' ? erase + '\u001b[1A' + erase : erase);
      visible = undefined;
      cursorAtLineStart = true;
    }
    return previous;
  }

  function clear() {
    clearInterval(interval);
    interval = undefined;
    return eraseFrame();
  }

  return {
    start({ tool, tools, step, verboseCall, completed }: Progress): void {
      if (!output.isTTY) return;
      clear();
      const label = activity(tool);
      let lastWidth = 0;
      const render = () => {
        const ms = performance.now() - started;
        const seconds = Math.floor(ms / 1000);
        const time = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
        const spinner = frames[Math.floor(ms / 125) % frames.length];
        // Reserve the last column to avoid wrapping and orphaning a frame.
        const width = (output.columns || 80) - 1;
        let line = `${spinner} ${label} · ${time}`;
        if (line.length > width) line = `${spinner} ${time}`;
        if (step && line.length + step.length + 3 <= width) line += ' · ' + step;
        const count = ` · ${tools} tool${tools === 1 ? '' : 's'}`;
        if (tools && line.length + count.length <= width) line += count;

        // Only the spinner row changes on a tick. Refit both rows on resize.
        if (completed && width !== lastWidth) eraseFrame();
        lastWidth = width;
        if (!visible) {
          if (verboseCall || !cursorAtLineStart) output.write('\n');
          const summary = completed?.format(width);
          output.write((summary ? summary + '\n' : '') + line.slice(0, width));
          visible = summary ? 'summary' : verboseCall ? 'verbose-tool' : 'status';
        } else {
          output.write(erase + line.slice(0, width));
        }
      };

      // Verbose calls leave the cursor after the arguments. Only open a new
      // line for a slow call, so immediate results stay next to their calls.
      if (!verboseCall) render();
      interval = setInterval(render, 125);
      interval.unref?.();
    },

    clear,

    writeText(text: string): void {
      clear();
      if (text) {
        wroteText = true;
        output.write(text);
        cursorAtLineStart = /(?:\r?\n|\r)$/u.test(text);
      }
    },

    noteExternalOutput(): void {
      wroteText = true;
      cursorAtLineStart = false;
    },

    hasWrittenText(): boolean {
      return wroteText;
    },
  };
}
