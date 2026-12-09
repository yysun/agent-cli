/** Tracks one ordered checklist from model proposals and locally observed tool outcomes. */
import type { LLMToolDefinition } from 'llm-runtime';

export const PLAN_TOOL_NAME = 'update_plan';

const WORKSPACE_TOOLS = [
  'read_file', 'list_files', 'search_files', 'path_exists', 'write_file', 'create_directory', 'shell_cmd',
] as const;
type WorkspaceTool = typeof WORKSPACE_TOOLS[number];
type StepStatus = 'pending' | 'working' | 'completed' | 'unfinished' | 'revised' | 'stopped';
type PlanStatus = 'running' | 'waiting' | 'completed' | 'unfinished' | 'stopped';

export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  pending: 'Planned',
  working: 'Working',
  completed: 'Completed',
  unfinished: 'Unfinished',
  revised: 'Revised',
  stopped: 'Stopped',
};

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  running: 'Plan',
  waiting: 'Plan · waiting for input',
  completed: 'Plan complete',
  unfinished: 'Plan unfinished',
  stopped: 'Plan stopped',
};

type StepEvidence = {
  tool: WorkspaceTool;
  target: string;
  parameters: string[];
  directory: string;
  pattern: string;
};
type PlanStep = { label: string; status: StepStatus; detail?: string };
type TrackedStep = PlanStep & { evidence: StepEvidence };
export type TurnPlanSnapshot = {
  status: PlanStatus;
  reason?: string;
  steps: PlanStep[];
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readResult(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'string') return record(value);

  try {
    return record(JSON.parse(value));
  } catch {
    return undefined;
  }
}

function publicText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return text.length <= maxLength ? text : '';
}

function readSteps(value: unknown, minimum: number): TrackedStep[] | undefined {
  if (!Array.isArray(value) || value.length < minimum || value.length > 5) return undefined;

  const steps: TrackedStep[] = [];
  for (const item of value) {
    const definition = record(item);
    const label = publicText(definition?.label, 120);
    const tool = WORKSPACE_TOOLS.find((candidate) => candidate === definition?.tool);
    const target = typeof definition?.target === 'string' ? definition.target : '';
    const parameters = definition?.parameters ?? [];
    const directory = commandDirectory(definition?.directory);
    const pattern = String(definition?.pattern ?? '').trim();
    if (!label || !tool || !target || !Array.isArray(parameters)
      || parameters.length > 40 || !parameters.every((part) => typeof part === 'string')
      || (tool === 'search_files' && !pattern)) return undefined;

    steps.push({ label, status: 'pending', evidence: { tool, target, parameters, directory, pattern } });
  }
  return steps;
}

function confirmsSuccess(name: string, result: unknown, data?: Record<string, unknown>): boolean {
  if (data?.ok === false || data?.status === 'error' || data?.status === 'failed') return false;

  switch (name) {
    case 'read_file':
      return typeof data?.filePath === 'string' && typeof data.content === 'string';
    case 'list_files':
    case 'search_files':
      return Array.isArray(data?.entries);
    case 'path_exists':
      return typeof data?.exists === 'boolean';
    case 'write_file':
    case 'create_directory':
      return data?.ok === true && data.status === 'success';
    case 'shell_cmd':
      return (data?.ok === true && data.exit_code === 0)
        || (typeof result === 'string' && /^status: success\r?\nexit_code: 0\r?\n/u.test(result));
    default:
      return false;
  }
}

function commandDirectory(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '.';
}

function commandParameters(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  // The runtime accepts a scalar string as a one-argument array.
  return typeof value === 'string' && value ? [value] : [];
}

export function describeToolFailureArtifact(content: string): string | undefined {
  const result = readResult(content);
  if (result?.errorType !== 'tool_execution_failed') return undefined;

  if (result.code === 'invalid_arguments_json' || result.code === 'invalid_arguments_shape'
    || result.code === 'batch_preflight_failed') {
    return 'A tool batch was rejected because its arguments were invalid.';
  }
  return 'A tool did not confirm success for this step.';
}

export class TurnPlan {
  private steps: TrackedStep[] = [];
  private status: PlanStatus = 'running';
  private reason: string | undefined;
  private active: TrackedStep | undefined;
  private workStarted = false;
  private untrackedWork = false;
  private matchingResult = false;
  private retriedPlainCompletionFor: TrackedStep | undefined;
  private proposalCount = 0;

  constructor(
    private readonly publish: (snapshot: TurnPlanSnapshot) => void,
    private readonly resolvePath: (target: string) => string,
  ) {}

  get exists(): boolean {
    return this.steps.length > 0;
  }

  tool(): LLMToolDefinition {
    return {
      name: PLAN_TOOL_NAME,
      evidenceKind: 'none',
      description: 'Show a short checklist for a multi-step workspace turn. Use set(steps) before work, advance after seeing the declared operation succeed, and revise(steps,reason) to replace unfinished work when scope changes or a step fails. The first step starts immediately. An advance activates the next step. Each step declares {label,tool,target}: target is the exact path or shell executable. For shell_cmd include the exact parameters in order and directory if set. For search_files include the exact pattern. Keep public labels and revision reasons concise. A plan update can precede the next work call in the same response.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['set', 'advance', 'revise'] },
          steps: {
            type: 'array',
            minItems: 1,
            maxItems: 5,
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', minLength: 1, maxLength: 120 },
                tool: { type: 'string', enum: [...WORKSPACE_TOOLS] },
                target: { type: 'string', minLength: 1 },
                parameters: { type: 'array', maxItems: 40, items: { type: 'string' } },
                directory: { type: 'string', minLength: 1 },
                pattern: { type: 'string', minLength: 1 },
              },
              required: ['label', 'tool', 'target'],
              additionalProperties: false,
            },
          },
          reason: { type: 'string', minLength: 1, maxLength: 220 },
        },
        required: ['action'],
        additionalProperties: false,
      },
      execute: (args) => this.propose(args),
    };
  }

  private snapshot(): void {
    this.publish({
      status: this.status,
      reason: this.reason,
      steps: this.steps.map(({ label, status, detail }) => ({ label, status, detail })),
    });
  }

  private activateNext(): void {
    this.active = this.steps.find((step) => step.status === 'pending');
    if (this.active) this.active.status = 'working';
    this.matchingResult = false;
  }

  private advanceActiveStep(): boolean {
    if (!this.active || this.active.detail || !this.matchingResult) return false;
    this.active.status = 'completed';
    this.activateNext();
    return true;
  }

  resolvePlainCompletion(): 'complete' | 'retry' | 'unfinished' {
    if (!this.active) return 'complete';
    if (!this.steps.some((step) => step.status === 'pending') && this.advanceActiveStep()) return 'complete';

    // Give the model one chance to continue this step before reporting a partial turn.
    if (this.retriedPlainCompletionFor === this.active) return 'unfinished';
    this.retriedPlainCompletionFor = this.active;
    return 'retry';
  }

  private propose(args: Record<string, unknown>): { accepted: boolean; error?: string } {
    if (++this.proposalCount > 24) return { accepted: false, error: 'Plan update limit reached.' };

    if (args.action === 'advance') {
      if ('steps' in args || 'reason' in args || !this.advanceActiveStep()) {
        return { accepted: false, error: 'Advance only after matching successful work without failed or unverified results.' };
      }
    } else if (args.action === 'set') {
      const steps = readSteps(args.steps, 2);
      if ('reason' in args || this.exists || this.workStarted || !steps) {
        return { accepted: false, error: 'Set two to five steps once, before starting substantive work.' };
      }
      this.steps = steps;
      this.activateNext();
    } else if (args.action === 'revise') {
      const steps = readSteps(args.steps, 1);
      const reason = publicText(args.reason, 220);
      if (!this.exists || !steps || !reason || this.steps.length + steps.length > 10) {
        return { accepted: false, error: 'Provide a short reason and one to five replacement steps, within the checklist limit.' };
      }
      for (const step of this.steps) {
        if (step.status === 'pending' || step.status === 'working') step.status = 'revised';
      }
      this.steps.push(...steps);
      this.reason = reason;
      this.activateNext();
    } else {
      return { accepted: false, error: 'Unknown plan action.' };
    }

    this.snapshot();
    return { accepted: true };
  }

  private matches(
    expected: StepEvidence,
    name: string,
    args: Record<string, unknown>,
    data?: Record<string, unknown>,
  ): boolean {
    if (expected.tool !== name) return false;

    if (name === 'shell_cmd') {
      const parameters = commandParameters(args.parameters);
      return expected.target.trim() === String(args.command ?? '').trim()
        && this.resolvePath(expected.directory) === this.resolvePath(commandDirectory(args.directory))
        && expected.parameters.length === parameters.length
        && expected.parameters.every((part, index) => part === parameters[index]);
    }

    // Read paths can resolve to a loaded skill's directory. Match the path
    // the tool actually used, preserving significant spaces in file names.
    const target = name === 'read_file' || name === 'write_file' ? data?.filePath : data?.path;
    return typeof target === 'string' && this.resolvePath(expected.target) === this.resolvePath(target)
      && (name !== 'search_files' || expected.pattern === data?.pattern);
  }

  observeTool(name: string, args: Record<string, unknown>, result: unknown): void {
    this.workStarted = true;
    if (!this.active) {
      if (this.exists) this.untrackedWork = true;
      return;
    }

    const data = readResult(result);
    if (!confirmsSuccess(name, result, data)) {
      const detail = name === 'shell_cmd'
        ? 'A command failed or did not report a successful exit.'
        : 'A tool did not confirm success for this step.';
      this.noteFailure(detail);
    } else if (this.matches(this.active.evidence, name, args, data)) {
      this.matchingResult = true;
    }
  }

  noteFailure(detail: string): void {
    if (!this.active) {
      if (this.exists) this.untrackedWork = true;
      return;
    }
    if (this.active.detail) return;
    this.active.detail = detail;
    this.snapshot();
  }

  waitForInput(waiting: boolean): void {
    if (!this.exists) return;
    this.status = waiting ? 'waiting' : 'running';
    this.snapshot();
  }

  settle(outcome: 'completed' | 'unfinished' | 'stopped', reason?: string): void {
    if (!this.exists || (this.status !== 'running' && this.status !== 'waiting')) return;

    const unfinished = this.steps.filter((step) => step.status === 'pending' || step.status === 'working');
    this.status = outcome === 'completed' && (unfinished.length > 0 || this.untrackedWork) ? 'unfinished' : outcome;
    this.reason = reason ?? (this.untrackedWork
      ? 'Some work ran outside the checklist.'
      : this.status === 'unfinished' ? 'The turn ended before all steps were confirmed.' : this.reason);

    for (const step of unfinished) step.status = this.status === 'stopped' ? 'stopped' : 'unfinished';
    this.snapshot();
  }
}
