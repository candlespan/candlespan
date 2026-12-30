import { expect, test, vi } from 'vitest';
import { distanceTo, hitsAt, type HitActions } from '../../../src/alerts/hits.ts';
import { readAlert } from '../../../src/alerts/read.ts';
import type { Alert } from '../../../src/alerts/types.ts';
import type { PointerAt } from '../../../src/module-types.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

const mouse = (x: number, y: number) => ({ x, y, touch: false, reach: 6 }) as PointerAt;
const finger = (x: number, y: number) => ({ ...mouse(x, y), touch: true, reach: 20 }) as PointerAt;
/** A label in the middle of a plot, 100 px wide, for alerts whose lines are at these heights. */
const painted = (...lines: number[]) => ({
  halfWidth: 50,
  label: { x: 300, y: lines[0]!, placed: lines.map((y) => ({ alert: readAlert(alertAt(y)), price: y, y })) },
});

function setup() {
  const [press, drag, run] = [
    vi.fn<(alert: Alert) => void>(),
    vi.fn<NonNullable<HitActions['drag']>>(),
    vi.fn<() => void>(),
  ];
  const gone = new Set<string>();
  const actions: HitActions = {
    isThere: ({ id }) => !gone.has(id),
    title: ({ id }) => id,
    items: () => [{ key: 'pause', label: 'Pause', run }],
    press,
    drag,
    guarded: undefined,
    icon: 'M0 0',
  };
  return {
    press,
    drag,
    run,
    gone,
    hits: (at: PointerAt, ...lines: number[]) => hitsAt([painted(...lines)], at, actions),
    without: (at: PointerAt) => hitsAt([painted(200)], at, { ...actions, press: undefined, drag: undefined }),
  };
}

test('a mouse is as far from a label as from what is painted, and a finger has 44 px around its middle', () => {
  const far = (at: PointerAt, halfWidth = 50) => distanceTo({ ...painted(200), halfWidth }, at);
  expect([far(mouse(300, 200)), far(mouse(350, 211)), far(mouse(353, 215)), far(mouse(300, 191 - 4))]).toEqual([
    0, 0, 5, 2,
  ]);
  expect([far(finger(350, 222)), far(finger(351, 200)), far(finger(300, 223))]).toEqual([0, Infinity, Infinity]);
  // A narrow label is not too small for a finger.
  expect([far(finger(322, 200), 10), far(finger(323, 200), 10)]).toEqual([0, Infinity]);
});

test('a line is in reach everywhere, but only the label of a single alert is a grip', () => {
  const { hits, drag } = setup();
  expect([hits(mouse(10, 206), 200).length, hits(mouse(10, 207), 200).length]).toEqual([1, 0]);
  expect(hits(mouse(10, 200), 200)[0]!.drag).toBeUndefined();
  expect(hits(mouse(300, 217), 200)[0]!.drag).toBeDefined();
  expect(hits(mouse(300, 200), 200, 205).map((each) => [each.title, each.distance, !!each.drag])).toEqual([
    ['at-200', 0, false],
    ['at-205', 0, false],
  ]);
  const at = mouse(300, 200);
  hits(at, 200)[0]!.drag!(at);
  expect(drag).toHaveBeenCalledWith(expect.objectContaining({ id: 'at-200' }), at);
});

test('a press and the menu act on the alert that was meant, and on nothing once that is another one', () => {
  const { hits, press, run, gone } = setup();
  const at = mouse(300, 200);
  const [hit] = hits(at, 200);
  const items = () => (typeof hit!.items === 'function' ? hit!.items(at) : []) as readonly { run(): void }[];
  hit!.press!(at);
  const [item] = items();
  item!.run();
  expect([press.mock.calls.map(([{ id }]) => id), run.mock.calls.length, hit!.title]).toEqual([
    ['at-200'],
    1,
    'at-200',
  ]);
  gone.add('at-200');
  hit!.press!(at);
  item!.run();
  expect([press.mock.calls.length, run.mock.calls.length, hit!.title, items()]).toEqual([1, 1, undefined, []]);
});

test('where nobody can change an alert it is no button and no grip', () => {
  const [hit] = setup().without(mouse(300, 200));
  expect(['press' in hit!, 'drag' in hit!]).toEqual([false, false]);
});
