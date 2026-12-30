import { expect, test } from 'vitest';
import { hitsAt, type HitActions } from '../../../src/alerts/hits.ts';
import { holdAlert, type HeldAlert } from '../../../src/alerts/hold.ts';
import { labelsOf, placedIn } from '../../../src/alerts/labels.ts';
import { readAlert } from '../../../src/alerts/read.ts';
import type { Frame, PointerAt } from '../../../src/module-types.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

/** 400 high with the prices from 90 to 110, or on a logarithm from 0.01 to 100. */
const LINEAR = { height: 400, y: (price: number) => (110 - price) * 20, value: (y: number) => 110 - y / 20 } as Frame;
const LOG = {
  height: 400,
  y: (price: number) => (2 - Math.log10(price)) * 100,
  value: (y: number) => 10 ** (2 - y / 100),
} as Frame;
const at = (y: number, more: Partial<PointerAt> = {}) => ({ x: 300, y, reach: 6, touch: false, ...more }) as PointerAt;

function grab(price: number, { tickSize = 0.05, frame = LINEAR, from = 0 } = {}) {
  const alert = readAlert(alertAt(price));
  const log: string[] = [];
  const state = { isThere: true, shown: null as HeldAlert | null };
  const hold = holdAlert(alert, at(frame.y(price) + from), {
    tickSize,
    frame: () => frame,
    isThere: () => state.isThere,
    show: (held) => void (state.shown = held),
    drop: (_, to) => void log.push(`drop ${to}`),
    ask: (_, to) => void log.push(`ask ${to}`),
  });
  const draw = () => state.shown && (state.shown.drawn = state.shown.price);
  const drag = (...places: number[]) => places.forEach((y) => (hold.move(at(y)), draw()));
  const release = (edge = false) => hold.release({ ...at(0), edge });
  return { hold, log, state, drag, draw, release };
}

test('a release writes the price of the last picture once, on a step', () => {
  const { hold, log, drag, release, state } = grab(100);
  drag(210, 183);
  expect(state.shown!.price).toBe(100.85);
  // Nobody has seen this one.
  hold.move(at(20));
  release();
  expect([log, state.shown]).toEqual([['drop 100.85'], null]);
});

test('the line keeps its distance to the pointer, and back at its place it has not moved', () => {
  const { log, drag, release, state } = grab(100.02, { from: 5 });
  drag(300);
  expect(state.shown!.price).toBe(95.25);
  drag(LINEAR.y(100.02) + 5.5);
  expect(state.shown!.price).toBe(100.02);
  release();
  expect(log).toEqual([]);
});

test('a cancel, a change from elsewhere and the edge write nothing', () => {
  const cancelled = grab(100);
  cancelled.drag(100);
  cancelled.hold.cancel('escape');
  const changed = grab(100);
  changed.drag(100);
  changed.state.isThere = false;
  changed.drag(120);
  expect(changed.state.shown).toBeNull();
  changed.release();
  const edge = grab(100);
  edge.drag(-50);
  edge.release(true);
  expect([cancelled.log, changed.log, edge.log]).toEqual([[], [], ['ask 110']]);
});

test('on a logarithm it stops above zero', () => {
  const { drag, state } = grab(1, { frame: LOG, tickSize: 0.5 });
  drag(250);
  expect(state.shown!.price).toBe(0.5);
  drag(390);
  expect(state.shown!.price).toBe(0.5);
});

const actions = (): HitActions => ({
  isThere: () => true,
  title: ({ id }) => id,
  drag: () => ({ move() {}, release() {}, cancel() {} }),
  press() {},
  items: () => [],
});
const painted = (...prices: number[]) => {
  const placed = placedIn(
    prices.map((price) => readAlert(alertAt(price))),
    ({ rule }) => rule.price,
    LINEAR,
  );
  return labelsOf(placed, { width: 600, height: 400, legendHeight: 0 }, 26).map((label) => ({ label, halfWidth: 50 }));
};

test('only the label of a single alert can be dragged, and the line can be pressed', () => {
  const [onLabel] = hitsAt(painted(100), at(208), actions());
  const [onLine] = hitsAt(painted(100), at(203, { x: 20 }), actions());
  expect([onLabel!.distance, !!onLabel!.drag, onLine!.distance, !!onLine!.drag, !!onLine!.press]).toEqual([
    0,
    true,
    3,
    false,
    true,
  ]);
  expect(hitsAt(painted(100), at(212, { x: 20 }), actions())).toEqual([]);
});

test('a finger has 44 px around the bell', () => {
  const finger = { touch: true, reach: 12 };
  expect(hitsAt(painted(100), at(221, finger), actions())[0]!.drag).toBeDefined();
  expect(hitsAt(painted(100), at(223, finger), actions())).toEqual([]);
});

test('a count gives its members, and none of them moves', () => {
  const hits = hitsAt(painted(100, 100.2), at(196), actions());
  expect(hits.map(({ title, drag }) => [title, drag])).toEqual([
    ['at-100.2', undefined],
    ['at-100', undefined],
  ]);
});

test('what has changed since the press has no title, no items, and does nothing', () => {
  let isThere = true;
  const pressed: string[] = [];
  const [hit] = hitsAt(painted(100), at(200), {
    ...actions(),
    isThere: () => isThere,
    press: ({ id }) => void pressed.push(id),
    items: ({ id }) => [{ key: 'a', label: '', run: () => void pressed.push(id) }],
  });
  const [item] = (hit!.items as (at: PointerAt) => readonly { run(): void }[])(at(200));
  isThere = false;
  item!.run();
  hit!.press!(at(200));
  expect([hit!.title, pressed]).toEqual([undefined, []]);
});
