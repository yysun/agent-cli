/**
 * Turn checklist maintained by the model, like Codex's `update_plan`.
 *
 * - Each `update_plan` call replaces the whole list of steps and their statuses; the host checks
 *   the shape only and never matches steps against tool results.
 * - The checklist is display only: it never decides when the turn ends or what is printed.
 * - At turn end, open steps show as Unfinished (or Stopped on cancellation).
 */
import type { LLMToolDefinition } from 'llm-runtime';

export const PLAN_TOOL_NAME = 'update_plan';

const MAX_STEPS = 10;
const MAX_UPDATES = 24;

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

type PlanStep = { label: string; status: StepStatus; detail?: string };
export type TurnPlanSnapshot = {
  status: PlanStatus;
  reason?: string;
  steps: PlanStep[];
};

const MODEL_STATUSES: Record<string, StepStatus> = {
  pending: 'pending',
  in_progress: 'working',
  completed: 'completed',
};

function publicText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return text.length <= maxLength ? text : '';
}

function readSteps(value: unknown): PlanStep[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_STEPS) return undefined;

  const steps: PlanStep[] = [];
  for (const item of value) {
    const entry = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    const label = publicText(entry.step, 120);
    const status = MODEL_STATUSES[String(entry.status)];
    if (!label || !status) return undefined;
    steps.push({ label, status });
  }
  return steps.filter((step) => step.status === 'working').length <= 1 ? steps : undefined;
}

export class TurnPlan {
  private steps: PlanStep[] = [];
  private status: PlanStatus = 'running';
  private reason: string | undefined;
  private updates = 0;

  constructor(private readonly publish: (snapshot: TurnPlanSnapshot) => void) {}

  get exists(): boolean {
    return this.steps.length > 0;
  }

  tool(): LLMToolDefinition {
    return {
      name: PLAN_TOOL_NAME,
      evidenceKind: 'none',
      description: 'Updates the task plan shown to the user. Provide an optional explanation and the whole list of steps, each with a status. At most one step can be in_progress at a time.',
      parameters: {
        type: 'object',
        properties: {
          explanation: { type: 'string', maxLength: 220 },
          plan: {
            type: 'array',
            minItems: 1,
            maxItems: MAX_STEPS,
            description: 'The list of steps',
            items: {
              type: 'object',
              properties: {
                step: { type: 'string', minLength: 1, maxLength: 120 },
                status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              },
              required: ['step', 'status'],
              additionalProperties: false,
            },
          },
        },
        required: ['plan'],
        additionalProperties: false,
      },
      execute: (args) => this.update(args),
    };
  }

  private snapshot(): void {
    this.publish({ status: this.status, reason: this.reason, steps: this.steps.map((step) => ({ ...step })) });
  }

  private update(args: Record<string, unknown>): { accepted: boolean; error?: string } {
    if (++this.updates > MAX_UPDATES) return { accepted: false, error: 'Plan update limit reached.' };

    const steps = readSteps(args.plan);
    if (!steps) {
      return {
        accepted: false,
        error: `Send 1 to ${MAX_STEPS} steps, each with a short step text and a status of pending, in_progress or completed, with at most one in_progress.`,
      };
    }
    this.steps = steps;
    this.reason = publicText(args.explanation, 220) || undefined;
    this.snapshot();
    return { accepted: true };
  }

  waitForInput(waiting: boolean): void {
    if (!this.exists) return;
    this.status = waiting ? 'waiting' : 'running';
    this.snapshot();
  }

  settle(outcome: 'completed' | 'unfinished' | 'stopped', reason?: string): void {
    if (!this.exists || (this.status !== 'running' && this.status !== 'waiting')) return;

    const open = this.steps.filter((step) => step.status === 'pending' || step.status === 'working');
    this.status = outcome === 'completed' && open.length > 0 ? 'unfinished' : outcome;
    this.reason = reason ?? (this.status === 'unfinished'
      ? 'The turn ended before all steps were marked completed.'
      : this.reason);

    for (const step of open) step.status = this.status === 'stopped' ? 'stopped' : 'unfinished';
    this.snapshot();
  }
}
