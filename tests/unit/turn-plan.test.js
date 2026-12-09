/**
 * The turn checklist is model-maintained and display only: each update replaces the list, only its
 * shape is checked, and open steps show as Unfinished or Stopped when the turn ends.
 */
import { describe, expect, it } from 'vitest';
import { TurnPlan } from '../../core/turn-plan.js';

function setup() {
  const snapshots = [];
  const plan = new TurnPlan((snapshot) => snapshots.push(snapshot));
  const update = (args) => plan.tool().execute(args);
  return { plan, snapshots, update };
}

describe('TurnPlan', () => {
  it('shows the whole list the model sends', () => {
    const { snapshots, update } = setup();

    expect(update({ explanation: 'Two steps.', plan: [
      { step: 'Edit package.json', status: 'in_progress' },
      { step: 'Run the check', status: 'pending' },
    ] })).toEqual({ accepted: true });

    expect(snapshots.at(-1)).toEqual({
      status: 'running',
      reason: 'Two steps.',
      steps: [{ label: 'Edit package.json', status: 'working' }, { label: 'Run the check', status: 'pending' }],
    });
  });

  it('replaces the list on each update', () => {
    const { snapshots, update } = setup();
    update({ plan: [{ step: 'A', status: 'in_progress' }, { step: 'B', status: 'pending' }] });

    update({ plan: [{ step: 'A', status: 'completed' }, { step: 'C', status: 'in_progress' }] });

    expect(snapshots.at(-1).steps).toEqual([{ label: 'A', status: 'completed' }, { label: 'C', status: 'working' }]);
    expect(snapshots.at(-1).reason).toBeUndefined();
  });

  it.each([
    [{ plan: [] }],
    [{ plan: [{ step: 'A', status: 'done' }] }],
    [{ plan: [{ step: '', status: 'pending' }] }],
    [{ plan: [{ step: 'A', status: 'in_progress' }, { step: 'B', status: 'in_progress' }] }],
    [{ plan: Array.from({ length: 11 }, (_, index) => ({ step: `S${index}`, status: 'pending' })) }],
  ])('rejects an invalid list without changing the shown plan', (args) => {
    const { plan, snapshots, update } = setup();

    expect(update(args)).toEqual(expect.objectContaining({ accepted: false }));
    expect(snapshots).toEqual([]);
    expect(plan.exists).toBe(false);
  });

  it('marks open steps Unfinished when the turn ends', () => {
    const { plan, snapshots, update } = setup();
    update({ plan: [{ step: 'A', status: 'completed' }, { step: 'B', status: 'in_progress' }] });

    plan.settle('completed');

    expect(snapshots.at(-1)).toEqual({
      status: 'unfinished',
      reason: 'The turn ended before all steps were marked completed.',
      steps: [{ label: 'A', status: 'completed' }, { label: 'B', status: 'unfinished' }],
    });
  });

  it('completes when every step is completed, and stops on cancellation', () => {
    const done = setup();
    done.update({ plan: [{ step: 'A', status: 'completed' }] });
    done.plan.settle('completed');
    expect(done.snapshots.at(-1).status).toBe('completed');

    const stopped = setup();
    stopped.update({ plan: [{ step: 'A', status: 'in_progress' }] });
    stopped.plan.settle('stopped', 'Tool approval did not go through.');
    expect(stopped.snapshots.at(-1)).toEqual(expect.objectContaining({
      status: 'stopped',
      steps: [{ label: 'A', status: 'stopped' }],
    }));
  });
});
