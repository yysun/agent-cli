/** Tracks one ordered checklist from model proposals and locally observed tool outcomes. */
import type { LLMToolDefinition } from 'llm-runtime';

export const PLAN_TOOL_NAME = 'update_plan';

const STEP_KINDS = ['read', 'change', 'command'] as const;
type StepKind = typeof STEP_KINDS[number];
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

type StepDefinition = { label: string; kind: StepKind };
type PlanStep = StepDefinition & { status: StepStatus; detail?: string };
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

function readSteps(value: unknown, minimum: number): StepDefinition[] | undefined {
  if (!Array.isArray(value) || value.length < minimum || value.length > 5) return undefined;

  const steps: StepDefinition[] = [];
  for (const item of value) {
    const definition = record(item);
    const label = publicText(definition?.label, 120);
    const kind = STEP_KINDS.find((candidate) => candidate === definition?.kind);
    if (!label || !kind) return undefined;
    steps.push({ label, kind });
  }
  return steps;
}

function resultKind(name: string, result: unknown): StepKind | undefined {
  const data = readResult(result);
  if (data?.ok === false || data?.status === 'error' || data?.status === 'failed') return undefined;

  switch (name) {
    case 'read_file':
      return typeof data?.filePath === 'string' && typeof data.content === 'string' ? 'read' : undefined;
    case 'list_files':
    case 'search_files':
      return Array.isArray(data?.entries) ? 'read' : undefined;
    case 'path_exists':
      return typeof data?.exists === 'boolean' ? 'read' : undefined;
    case 'write_file':
    case 'create_directory':
      return data?.ok === true && data.status === 'success' ? 'change' : undefined;
    case 'shell_cmd':
      if (data?.ok === true && data.exit_code === 0) return 'command';
      return typeof result === 'string' && /^status: success\r?\nexit_code: 0\r?\n/u.test(result)
        ? 'command'
        : undefined;
    default:
      return undefined;
  }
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
  private steps: PlanStep[] = [];
  private status: PlanStatus = 'running';
  private reason: string | undefined;
  private active: PlanStep | undefined;
  private workStarted = false;
  private untrackedWork = false;
  private matchingResult = false;
  private proposalCount = 0;

  constructor(private readonly publish: (snapshot: TurnPlanSnapshot) => void) {}

  get exists(): boolean {
    return this.steps.length > 0;
  }

  tool(): LLMToolDefinition {
    return {
      name: PLAN_TOOL_NAME,
      evidenceKind: 'none',
      description: 'Show the user a short checklist for a multi-step workspace turn. Use set(steps) before work, advance after seeing successful results for the current step, and revise(steps,reason) to replace unfinished steps when scope changes or a step fails. The first step starts immediately. An advance activates the next step. Each step is {label,kind}: read for workspace reads, change for file or directory changes, command for shell work or verification. Make labels concrete about what the tool can establish. State revision reasons in one public sentence. A plan update can precede the next work call in the same response.',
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
                kind: { type: 'string', enum: [...STEP_KINDS] },
              },
              required: ['label', 'kind'],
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
      steps: this.steps.map((step) => ({ ...step })),
    });
  }

  private activateNext(): void {
    this.active = this.steps.find((step) => step.status === 'pending');
    if (this.active) this.active.status = 'working';
    this.matchingResult = false;
  }

  private propose(args: Record<string, unknown>): { accepted: boolean; error?: string } {
    if (++this.proposalCount > 24) return { accepted: false, error: 'Plan update limit reached.' };

    if (args.action === 'advance') {
      if ('steps' in args || 'reason' in args || !this.active || this.active.detail || !this.matchingResult) {
        return { accepted: false, error: 'Advance only after matching successful work without failed or unverified results.' };
      }
      this.active.status = 'completed';
      this.activateNext();
    } else if (args.action === 'set') {
      const steps = readSteps(args.steps, 2);
      if ('reason' in args || this.exists || this.workStarted || !steps) {
        return { accepted: false, error: 'Set two to five steps once, before starting substantive work.' };
      }
      this.steps = steps.map((step) => ({ ...step, status: 'pending' }));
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
      this.steps.push(...steps.map((step): PlanStep => ({ ...step, status: 'pending' })));
      this.reason = reason;
      this.activateNext();
    } else {
      return { accepted: false, error: 'Unknown plan action.' };
    }

    this.snapshot();
    return { accepted: true };
  }

  observeTool(name: string, result: unknown): void {
    this.workStarted = true;
    if (!this.active) {
      if (this.exists) this.untrackedWork = true;
      return;
    }

    const kind = resultKind(name, result);
    if (!kind) {
      const detail = name === 'shell_cmd'
        ? 'A command failed or did not report a successful exit.'
        : 'A tool did not confirm success for this step.';
      this.noteFailure(detail);
    } else if (kind === this.active.kind) {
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
