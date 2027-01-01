import { expect, test, vi } from 'vitest';
import { SaveReports } from '../../../src/chart/save-reports.ts';
import type { SavedChart } from '../../../src/module-apis.ts';
import type { ChartError } from '../../../src/types.ts';

type OnSave = (now: SavedChart, before: SavedChart) => void;

const sizeOf = (size: number): SavedChart => ({ layout: { size: { size } } });
const sizeIn = (text: SavedChart): number => text.layout!.size!.size;
const listOf = (...keys: string[]) => keys.map((key) => ({ key }));
const active = (...keys: string[]): SavedChart => ({ layout: { indicators: { active: listOf(...keys) } } });
const START: SavedChart = {};

/** A chart whose text is set by hand. It has started, and the microtask has run. */
async function setup({
  start = START,
  before = start,
  isStarted = true,
}: { start?: SavedChart; before?: SavedChart; isStarted?: boolean } = {}) {
  const calls: [now: SavedChart, before: SavedChart][] = [];
  let run: OnSave | undefined; // what `onSave` does besides noting the call
  const note: OnSave = (now, before) => {
    calls.push([now, before]);
    run?.(now, before);
  };
  const chart = {
    text: start,
    handler: note as OnSave | undefined,
    saved: () => chart.text,
    onSave: () => chart.handler,
    failed: vi.fn<(error: ChartError) => void>(),
    untold: vi.fn<(before: SavedChart) => void>(),
  };
  const saves = new SaveReports(chart, before);
  if (isStarted) {
    saves.start();
    await Promise.resolve();
  }
  return {
    calls,
    chart,
    saves,
    note,
    does: (next: OnSave | undefined) => void (run = next),
    /** What the keeper does for a `set`. */
    set(text: SavedChart, counted?: object) {
      if (counted) {
        saves.changing('layout', 'indicators', { active: counted });
      }
      chart.text = text;
      saves.changed();
    },
    failures: () => chart.failed.mock.calls.map(([{ code, message }]) => `${code} ${message}`),
  };
}

const boom = () => {
  throw new Error('quota');
};

test('nothing at the start, one call per change, before is the text of the last call', async () => {
  const { calls, set, saves } = await setup();
  expect(calls).toEqual([]);
  const [a, b] = [sizeOf(1), sizeOf(2)];
  set(a);
  set(b);
  saves.changed();
  expect(calls).toHaveLength(2);
  expect(calls[0]![0]).toBe(a);
  expect(calls[0]![1]).toBe(START);
  expect(calls[1]![1]).toBe(a);
});

test('it throws: save-failed with the reason and the cause, and the next call has before of the start', async () => {
  const { calls, chart, does, failures, saves, set } = await setup();
  does(boom);
  set(sizeOf(1));
  saves.changed(); // of a `set` around the one that was told
  expect(failures()).toEqual(['save-failed "onSave" threw: quota']);
  expect((chart.failed.mock.calls[0]![0].cause as Error).message).toBe('quota');
  does(undefined);
  set(sizeOf(2));
  set(sizeOf(3));
  expect(calls).toEqual([
    [sizeOf(1), START],
    [sizeOf(2), START],
    [sizeOf(3), sizeOf(2)],
  ]);
});

test('a refused text is told to another onSave', async () => {
  const { chart, does, saves, set } = await setup();
  does(boom);
  set(sizeOf(1));
  const other = vi.fn<OnSave>();
  chart.handler = other;
  saves.changed();
  expect(other.mock.calls).toEqual([[sizeOf(1), START]]);
});

test('a list of the page that is changed for the first time is in before, and only once', async () => {
  const { calls, set } = await setup();
  set(active('sma~0'), listOf('sma~0', 'rsi~1'));
  set(active('sma~0', 'new'), listOf('sma~0'));
  expect(calls).toEqual([
    [active('sma~0'), active('sma~0', 'rsi~1')],
    [active('sma~0', 'new'), active('sma~0')],
  ]);
  expect(START).toEqual({});
});

test('also if all of it was removed, and if it was empty', async () => {
  const { calls, set } = await setup();
  set(active(), listOf('a'));
  expect(calls).toEqual([[active(), active('a')]]);
  const second = await setup();
  second.set(active('a'), []);
  expect(second.calls).toEqual([[active('a'), active()]]);
});

test('after a call that threw, the list of the first change stays in before', async () => {
  const { calls, does, set } = await setup();
  does(boom);
  set(active('sma~0'), listOf('sma~0', 'rsi~1'));
  does(undefined);
  set(active(), listOf('sma~0'));
  expect(calls.at(-1)).toEqual([active(), active('sma~0', 'rsi~1')]);
});

test('in the home where it is stored, beside what is there', async () => {
  const start = {
    layout: { indicators: { other: 1 }, size: { size: 1 } },
    person: { indicators: { active: listOf('p') } },
  };
  const { calls, set } = await setup({ start });
  const text = { ...start, layout: { indicators: { other: 1, active: [] } } };
  set(text, listOf('p'));
  expect(calls[0]![1]).toEqual({
    ...start,
    layout: { indicators: { other: 1, active: listOf('p') }, size: { size: 1 } },
  });
});

test('a list without keys and a number are not put in', async () => {
  const { calls, saves, set } = await setup();
  saves.changing('layout', 'size', { size: 1, levels: [47] });
  set(sizeOf(2));
  expect(calls[0]![1]).toBe(START);
});

test('onSave sets something itself: told after it, with the text that it has just taken', async () => {
  const { calls, does, set } = await setup();
  does((now) => sizeIn(now) === 1 && set(sizeOf(2)));
  set(sizeOf(1));
  expect(calls).toEqual([
    [sizeOf(1), START],
    [sizeOf(2), sizeOf(1)],
  ]);
});

test('onSave changes a list of the page: that list is in before of the next call, also when this one throws', async () => {
  for (const [end, before] of [
    [() => {}, { layout: { ...sizeOf(1).layout, ...active('a').layout } }],
    [boom, active('a')],
  ] as const) {
    const { calls, does, set } = await setup();
    does(() => {
      does(undefined);
      set(active(), listOf('a'));
      end();
    });
    set(sizeOf(1));
    expect(calls).toEqual([
      [sizeOf(1), START],
      [active(), before],
    ]);
  }
});

test('onSave always sets something: 100 calls and one report', async () => {
  const { calls, does, failures, saves, set } = await setup();
  does((now) => set(sizeOf(sizeIn(now) + 1)));
  set(sizeOf(1));
  saves.changed();
  expect(calls).toHaveLength(100);
  expect(failures()).toEqual([
    'save-failed "onSave" changes a setting every time it is called, and is not called for the last change',
  ]);
  does(undefined);
  set(sizeOf(500));
  expect(calls.at(-1)).toEqual([sizeOf(500), sizeOf(100)]);
});

test('open: nothing is told, and before is the opened text, also inside of onSave', async () => {
  const { calls, chart, does, saves, set } = await setup();
  const open = () => {
    chart.text = sizeOf(50);
    saves.opened();
  };
  open();
  saves.changed();
  expect(calls).toEqual([]);
  does(open);
  set(sizeOf(51));
  does(undefined);
  set(sizeOf(52));
  expect(calls).toEqual([
    [sizeOf(51), sizeOf(50)],
    [sizeOf(52), sizeOf(50)],
  ]);
});

test('without onSave, then with one: one call with all changes', async () => {
  const { calls, chart, note, saves, set } = await setup();
  chart.handler = undefined;
  set(sizeOf(1));
  set(sizeOf(2));
  chart.handler = note;
  saves.changed();
  expect(calls).toEqual([[sizeOf(2), START]]);
});

test('before start nothing, and a change before it is told once, in a microtask after it', async () => {
  const { calls, saves, set } = await setup({ isStarted: false });
  set(sizeOf(1));
  saves.start();
  expect(calls).toEqual([]);
  await Promise.resolve();
  expect(calls).toEqual([[sizeOf(1), START]]);
});

test('a change right after start is told at once and only once', async () => {
  const { calls, saves, set } = await setup({ isStarted: false });
  saves.start();
  set(sizeOf(1));
  expect(calls).toHaveLength(1);
  await Promise.resolve();
  expect(calls).toHaveLength(1);
});

test('a chart that goes on from a text that nobody has taken tells it, with the before of that one', async () => {
  const { calls } = await setup({ start: sizeOf(5), before: sizeOf(1) });
  expect(calls).toEqual([[sizeOf(5), sizeOf(1)]]);
});

test('close: a text that was refused is tried once more, one that was taken is not, and after it nothing', async () => {
  const { calls, chart, does, saves, set } = await setup();
  does(boom);
  set(sizeOf(1));
  does(undefined);
  saves.close();
  saves.close();
  set(sizeOf(2));
  expect(calls).toEqual([
    [sizeOf(1), START],
    [sizeOf(1), START],
  ]);
  expect(chart.untold).not.toHaveBeenCalled();
  const taken = await setup();
  taken.set(sizeOf(1));
  taken.saves.close();
  expect([taken.calls.length, taken.chart.untold.mock.calls]).toEqual([1, []]);
});

test('close: refused again, or no onSave: untold once with before', async () => {
  const refused = await setup();
  refused.does(boom);
  refused.set(sizeOf(1));
  refused.saves.close();
  expect([refused.calls.length, refused.chart.untold.mock.calls]).toEqual([2, [[START]]]);
  const without = await setup();
  without.chart.handler = undefined;
  without.set(sizeOf(1));
  without.saves.close();
  expect(without.chart.untold.mock.calls).toEqual([[START]]);
});

test('close inside of onSave, with a change in between: one more call with the newest text, and then the end', async () => {
  const { calls, chart, does, saves, set } = await setup();
  does(() => {
    does(undefined);
    chart.text = sizeOf(2);
    saves.close();
    expect(calls).toHaveLength(1);
  });
  set(sizeOf(1));
  expect(calls).toEqual([
    [sizeOf(1), START],
    [sizeOf(2), sizeOf(1)],
  ]);
  set(sizeOf(3));
  expect([calls.length, chart.untold.mock.calls]).toEqual([2, []]);
});

test('of several modules that keep it the newest is told, and when it leaves the one before it, and then the page', async () => {
  const { calls, saves, set } = await setup();
  const heard: string[] = [];
  const keeper = (name: string) =>
    saves.keep(
      (now) => void heard.push(`${name} ${sizeIn(now)}`),
      () => name === 'b',
    );
  const [endA, endB, endC] = [keeper('a'), keeper('b'), keeper('c')];
  set(sizeOf(1));
  endB();
  endB();
  set(sizeOf(2));
  endC();
  expect(saves.isNew?.(() => {})).toBe(false);
  set(sizeOf(3));
  expect([heard, calls]).toEqual([['c 1', 'c 2', 'a 3'], []]);
  endA();
  expect(saves.isNew).toBeUndefined();
  set(sizeOf(4));
  expect(calls.map(([now]) => sizeIn(now))).toEqual([4]);
});

test('what a module could not keep goes to the next one as soon as it leaves', async () => {
  const { saves, set, failures } = await setup();
  const heard = vi.fn();
  saves.keep(heard);
  const end = saves.keep(boom);
  set(sizeOf(1));
  expect([failures(), heard.mock.calls]).toEqual([['save-failed "onSave" threw: quota'], []]);
  end();
  expect(heard.mock.calls).toEqual([[sizeOf(1), START]]);
});
