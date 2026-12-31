import { describe, expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type VolumeStudiesApi,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import type { HitList, LegendRow } from '../../../../src/module-types.ts';
import type { Bar } from '../../../../src/types.ts';
import { DrawingChart } from '../../../helpers/drawings/drawn.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';
import { fakeModule, row as rowOf } from '../../../helpers/fake-module.ts';

/** Bar `i` has a volume of `i`, so that a sum tells which ones it has. All are at 50, which is at y 150. Bar 89 is at x 445. */
const BARS: readonly Bar[] = TIMES.map((time, i) => ({ time, open: 50, high: 50, low: 50, close: 50, volume: i }));
const xOf = (bar: number) => 445 + (bar - 89) * 10;
/** The line above the range. */
const TOP = 140;

function chartWith(options: VolumeStudiesOptions = {}, ...others: ReturnType<typeof fakeModule>[]) {
  const chart = new DrawingChart({}, volumeStudies({ controls: false, initial: [], ...options }), ...others);
  chart.paint({ bars: BARS });
  const api = chart.host.apis.volumeStudies as unknown as VolumeStudiesApi;
  /** The numbers of the first and the last bar of each. */
  const ranges = () =>
    api.active.map((study) =>
      study.id === 'fixed' ? [study.from, study.to].map((time) => TIMES.indexOf(time)) : study.id,
    );
  const profile = () => {
    const values = api.active[0] && api.valuesOf(api.active[0]);
    return values?.id === 'fixed' ? values.profiles[0] : undefined;
  };
  const use = () => {
    api.use('fixed');
    chart.paint();
  };
  const note = () =>
    (chart.host.panes[0]!.layers.map((layer) => layer.legend?.(99) as LegendRow | null).find(Boolean) ?? null)?.note
      ?.text;
  return { chart, api, ranges, profile, use, note };
}

const fixed = (from: number, to: number) => ({ id: 'fixed', from: TIMES[from]!, to: TIMES[to]! }) as const;

describe('a trader picks a range', () => {
  test('two clicks in any order: both bars and all between them', () => {
    const { chart, use, ranges, profile, note } = chartWith();
    use();
    expect(note()).toBe('pick the first bar');
    chart.click(xOf(84), 20);
    expect([note(), ranges()]).toEqual(['pick the last bar', []]);
    chart.over(xOf(83), 20);
    chart.click(xOf(82), 280);
    chart.paint();
    expect([ranges(), profile()!.bars, profile()!.total]).toEqual([[[82, 84]], 3, 82 + 83 + 84]);
    expect(chart.isTaken).toBe(false);
  });

  test('one drag of a mouse, and one that is broken off begins anew', () => {
    const { chart, use, ranges, api } = chartWith();
    use();
    chart.press(xOf(80), 20);
    chart.drag([xOf(82), 20]);
    chart.cancel('pointer');
    chart.pull([xOf(85), 20], [xOf(87), 20], [xOf(90), 20]);
    expect(ranges()).toEqual([[85, 90]]);
    expect(api.now.picking).toBeNull();
  });

  test('the second click of a double click is no last bar, and later the same bar is one', () => {
    vi.useFakeTimers();
    const { chart, use, ranges } = chartWith();
    use();
    chart.click(xOf(85), 20);
    chart.click(xOf(85), 20);
    expect(ranges()).toEqual([]);
    vi.advanceTimersByTime(500);
    chart.click(xOf(85), 20);
    expect(ranges()).toEqual([[85, 85]]);
    vi.useRealTimers();
  });

  test('by the keys and by a finger', () => {
    const { chart, use, ranges } = chartWith();
    use();
    for (const key of ['ArrowLeft', 'Enter', 'ArrowLeft', 'ArrowLeft', 'Enter']) {
      chart.key(key);
    }
    expect(ranges()).toEqual([[96, 98]]);
    use();
    chart.click(xOf(70), 20, true);
    chart.click(xOf(75), 20, true);
    expect(ranges()).toEqual([
      [96, 98],
      [70, 75],
    ]);
  });
});

describe('a trader changes it', () => {
  test('an end alone, over the other one, and both together as far as there are bars', () => {
    const { chart, ranges } = chartWith({ initial: [fixed(80, 82)] });
    chart.click(xOf(81), TOP);
    chart.pull([xOf(82), TOP], [xOf(84), 20], [xOf(85), 20]);
    expect(ranges()).toEqual([[80, 85]]);
    chart.pull([xOf(85), TOP], [xOf(82), 20], [xOf(78), 20]);
    expect(ranges()).toEqual([[78, 80]]);
    chart.pull([xOf(79), TOP], [xOf(85), 20], [xOf(93), 20]);
    expect(ranges()).toEqual([[92, 94]]);
    chart.pull([xOf(93), TOP], [xOf(98), 20], [xOf(103), 20]);
    expect(ranges()).toEqual([[97, 99]]);
  });

  test('its rows let the pointer through, and without a selection a drag on its line moves the chart', () => {
    const { chart, api } = chartWith({ initial: [fixed(80, 90)] });
    chart.press(xOf(81), 150);
    expect(chart.drag([xOf(85), 150])).toBe(true);
    chart.release(xOf(85), 150);
    chart.press(xOf(81), TOP);
    expect(chart.drag([xOf(85), TOP])).toBe(true);
    expect(api.active).toMatchObject([fixed(80, 90)]);
  });

  test('removed with Backspace and taken back, with its key', () => {
    const { chart, api } = chartWith({ initial: [fixed(80, 82)] });
    const before = api.active;
    chart.click(xOf(81), TOP);
    chart.key('Backspace');
    expect(api.active).toEqual([]);
    api.undo();
    expect(api.active).toEqual(before);
  });

  test('an order in the same place is not moved: a press asks which one is meant', () => {
    const moved = vi.fn<() => void>();
    const guarded: HitList = { open: () => null };
    const order = fakeModule(
      'order',
      ({ main }) =>
        void main.addLayer(
          rowOf('order', {
            hit: ({ x }) => [
              { distance: x === xOf(82) ? 1 : Infinity, title: 'Order', guarded, press: moved, drag: moved as never },
            ],
          }),
        ),
    );
    const { chart, ranges } = chartWith({ initial: [fixed(80, 82)] }, order);
    chart.click(xOf(82), TOP);
    expect([chart.lists, moved.mock.calls.length]).toEqual([1, 0]);
    // Selected, it is the one that is meant.
    chart.click(xOf(80), TOP);
    chart.pull([xOf(82), TOP], [xOf(84), 20], [xOf(85), 20]);
    expect([ranges(), moved.mock.calls.length]).toEqual([[[80, 85]], 0]);
  });
});

test('a range that has ended counts no bar behind it, and on a shorter interval all of its last bar', () => {
  const { chart, api, profile } = chartWith({ initial: [{ ...fixed(80, 82), interval: '1h' }] });
  const before = profile();
  chart.paint({ bars: [...BARS.slice(0, -1), { ...BARS.at(-1)!, volume: 5000 }] });
  expect([before!.total, profile() === before]).toEqual([80 + 81 + 82, true]);
  chart.update({ interval: '30m' });
  chart.paint({ interval: '30m', bars: BARS.flatMap((bar) => [bar, { ...bar, time: bar.time + 1_800_000 }]) });
  expect(profile()).toMatchObject({ bars: 6, total: 2 * (80 + 81 + 82) });
  chart.update({ interval: '4h' });
  chart.paint({ interval: '4h', bars: BARS.filter((_, i) => i % 4 === 0) });
  expect(api.valuesOf(api.active[0]!)).toBeNull();
});

test('the api takes both ends, and a wrong one changes nothing', () => {
  const { api, ranges } = chartWith();
  const added = api.add(fixed(10, 20));
  api.change(added, { to: TIMES[30]! });
  expect(ranges()).toEqual([[10, 30]]);
  expect(() => api.change(added, { from: TIMES[31]! })).toThrow('"from" is later than "to"');
  expect(() => api.add({ id: 'fixed', from: 1 } as never)).toThrow('needs "to"');
  expect(() => api.add({ id: 'anchoredVwap', from: 1, to: 2 } as never)).toThrow('"anchoredVwap" has no "to"');
  expect(ranges()).toEqual([[10, 30]]);
});

test('it is stored with the layout, and one that a page has written without an end is not shown', () => {
  const { chart, api } = chartWith({ initial: [{ id: 'fixed', from: 1 } as never] });
  expect([api.active, chart.errors.map(({ message }) => message)]).toEqual([
    [],
    [expect.stringContaining('"fixed" needs "to"')],
  ]);
  api.add(fixed(10, 20));
  expect(chart.saved.layout).toMatchObject({
    volumeStudies: {
      active: [
        { id: 'fixed', from: 1 },
        { ...fixed(10, 20), symbolId: 'ACME', interval: '1h' },
      ],
    },
  });
});
