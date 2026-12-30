import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Hit, HitList, HitQuestion, OpenHitList, PointerAt } from '../../../src/module-types.ts';
import { drawnPanes } from '../../helpers/drawn-panes.ts';
import { element, FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};
const AT: PointerAt = { x: 1, y: 2, value: 3, reach: 6, touch: false, index: 4, shift: false, ctrl: false, alt: false };
const [frame] = drawnPanes().frames;

/** A chart whose module "own" has something guarded. `list` is the one that the chart gets, and `asked` what its own one got. */
function setup(parts: Partial<OpenHitList> = {}, guarded?: unknown) {
  const chart = new FakeChart();
  const seen: { asked?: HitQuestion; closed: boolean[]; closes: number } = { closed: [], closes: 0 };
  const own: HitList = {
    open(question) {
      seen.asked = question;
      const close = () => {
        seen.closes++;
        question.closed(true);
      };
      return { element: element('list'), place: () => ({ x: 5, y: 6 }), refresh() {}, close, ...parts };
    },
  };
  const hit = { distance: 0, guarded: guarded ?? own } as Hit;
  chart.host.set([fakeModule('own', ({ main }) => void main.addLayer({ draw() {}, hit: () => hit }))]);
  const [given] = chart.host.panes[0]!.layers[0]!.hit!(AT, frame!) as readonly Hit[];
  const open = () =>
    given!.guarded!.open({ hits: [], at: AT, text: String, pick() {}, closed: (focus) => seen.closed.push(focus) });
  return { chart, given, seen, open };
}

const failed = ({ errors, host }: FakeChart) => [errors.map(({ code }) => code), host.failed];
const ONCE = [['module-failed'], ['own']];

test('anything but a list is a failure: guarded without one could move an order by mistake', () => {
  for (const wrong of [true, {}, 'yes']) {
    const { chart, given } = setup({}, wrong);
    expect([given, ...failed(chart)]).toEqual([undefined, ...ONCE]);
    expect(chart.errors[0]!.message).toContain('hitList of @candlespan/core/hit-list');
  }
});

test('it is closed once, whoever closes it', () => {
  const { chart, open, seen } = setup();
  const list = open()!;
  expect(list.place(frame!)).toEqual({ x: 5, y: 6 });
  list.close();
  seen.asked!.closed(false);
  expect([seen.closed, seen.closes, chart.errors]).toEqual([[true], 1, []]);
  // The frame that is being drawn can still have it.
  expect(list.place(frame!)).toBeNull();
});

test('one that closes and says nothing is closed all the same', () => {
  const { open, seen } = setup({ close() {} });
  open()!.close();
  expect(seen.closed).toEqual([false]);
});

test('its module leaves: closed, and not asked again', () => {
  const { chart, given, open, seen } = setup();
  open();
  chart.host.set([]);
  expect([seen.closed, seen.closes]).toEqual([[true], 1]);
  expect([open(), given!.guarded === undefined, seen.closes]).toEqual([null, false, 1]);
});

test('null opens nothing', () => {
  const { chart, open } = setup({}, { open: () => null });
  expect([open(), chart.errors]).toEqual([null, []]);
});

test('a throw in open: nothing opens, and the module is out', () => {
  for (const wrong of [{ open: fail }, { open: () => ({}) }]) {
    const { chart, open, seen } = setup({}, wrong);
    expect([open(), seen.closed, ...failed(chart)]).toEqual([null, [false], ...ONCE]);
  }
});

test('a throw in refresh or close: closed, and the module is out', () => {
  for (const name of ['refresh', 'close'] as const) {
    const { chart, open, seen } = setup({ [name]: fail });
    open()![name]();
    expect([seen.closed.length, ...failed(chart)]).toEqual([1, ...ONCE]);
  }
});

test('a throw in place stops the frame', () => {
  const { chart, open } = setup({ place: fail });
  const list = open()!;
  expect(() => list.place(frame!)).toThrow('Module "own" failed');
  expect(chart.errors).toEqual([]);
});
