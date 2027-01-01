import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type VolumeStudiesApi,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { vwapFrom } from '../../../../src/indicators/volume-studies/vwap.ts';
import type { LegendRow } from '../../../../src/module-types.ts';
import type { Bar } from '../../../../src/types.ts';
import { DrawingChart } from '../../../helpers/drawings/drawn.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';

const HOUR = 3_600_000;
const flat = (time: number, price: number, volume?: number): Bar => ({
  time,
  open: price,
  high: price,
  low: price,
  close: price,
  ...(volume !== undefined && { volume }),
});

test('the average weighs each bar with its volume, waits for the first volume, and breaks where one is missing', () => {
  const of = (bars: readonly (readonly [number, number?])[], from = 0) => {
    const { values, brokenAt } = vwapFrom(
      bars.map(([price, volume], i) => flat(i, price, volume)),
      from,
    );
    return [[...values], brokenAt];
  };
  expect(
    of([
      [10, 3],
      [14, 1],
      [20, 0],
    ]),
  ).toEqual([[10, 11, 11], null]);
  expect(
    of([
      [10, 0],
      [14, 1],
    ]),
  ).toEqual([[NaN, 14], null]);
  expect(of([[1, 9], [10, 3], [14], [20, 1]], 1)).toEqual([[NaN, 10, NaN, NaN], 2]);
  expect(vwapFrom([{ time: 0, open: 1, high: 12, low: 6, close: 9, volume: 2 }], 0).values[0]).toBe(9);
});

/** 100 bars of an hour at 50 with a volume of 1, but the one at `TIMES[89]`, x 445, is at 44 with 1 and the next at 56. */
const BARS = TIMES.map((time, i) => flat(time, i === 89 ? 44 : i === 90 ? 56 : 50, 1));

function chartWith(options: VolumeStudiesOptions = {}, bars: readonly Bar[] = BARS) {
  const chart = new DrawingChart({}, volumeStudies({ controls: false, initial: [], ...options }));
  chart.paint({ bars });
  const api = chart.host.apis.volumeStudies as unknown as VolumeStudiesApi;
  const row = (index = 99) =>
    chart.host.panes[0]!.layers.map((layer) => layer.legend?.(index) as LegendRow | null).at(-1) ?? null;
  const use = (id: Parameters<VolumeStudiesApi['use']>[0]) => {
    api.use(id);
    chart.paint();
  };
  const place = () => api.active.map((study) => ('from' in study ? study.from : null));
  const value = () => {
    const values = api.active[0] ? api.valuesOf(api.active[0]) : null;
    return values?.id === 'anchoredVwap' ? values.value : null;
  };
  return { chart, api, row, use, place, value, texts: (index?: number) => row(index)?.values.map(({ text }) => text) };
}

describe('a trader picks its first bar', () => {
  beforeEach(() => void vi.useRealTimers());

  test('with the mouse: it is shown under the pointer, and stored with the click', () => {
    const { chart, api, use, row, place, value } = chartWith();
    use('anchoredVwap');
    expect([api.now.picking, row()?.note?.text, row()?.always]).toEqual(['anchoredVwap', 'pick the first bar', true]);
    chart.over(455, 20);
    expect([chart.lines.length > 0, place(), chart.saved.layout]).toEqual([true, [], undefined]);
    chart.click(445, 20);
    expect(api.active).toMatchObject([
      { id: 'anchoredVwap', from: TIMES[89], symbolId: 'ACME', interval: '1h', inputs: { lineWidth: 2 } },
    ]);
    expect([api.now.picking, chart.isTaken]).toEqual([null, false]);
    chart.paint();
    expect(value()).toBeCloseTo((44 + 56 + 9 * 50) / 11, 10);
  });

  test('with a finger: a tap picks, and one that slides moves the crosshair from the newest bar on', () => {
    const { chart, use, place, row } = chartWith();
    use('anchoredVwap');
    chart.click(445, 20, true);
    expect(place()).toEqual([TIMES[89]]);
    use('anchoredVwap');
    chart.press(200, 200, true);
    chart.drag([190, 200], [150, 200]);
    chart.release(150, 200);
    expect(row()?.note?.text).toBe('Tap anywhere to set the point');
    chart.click(30, 30, true);
    expect(place()).toEqual([TIMES[89], TIMES[94]]);
  });

  test('with the keys: from the newest bar in view on, ten with Shift, and Enter', () => {
    const { chart, use, place } = chartWith();
    use('anchoredVwap');
    expect([
      chart.key('ArrowLeft', { shiftKey: true }),
      chart.key('ArrowRight'),
      chart.key('ArrowLeft'),
      chart.key('Enter'),
    ]).toEqual([true, true, true, true]);
    expect(place()).toEqual([TIMES[89]]);
    expect(chart.key('ArrowLeft')).toBe(false);
  });

  test('Escape, the button of its row, null and another interval end it, and nothing is stored', () => {
    const { chart, api, use, row, place } = chartWith();
    const ends = [
      () => chart.cancel('escape'),
      () => row()!.actions![0]!.run(null as never),
      () => use(null),
      () => chart.update({ interval: '1D' }),
    ];
    for (const end of ends) {
      use('anchoredVwap');
      chart.over(445, 20);
      end();
      expect([api.now.picking, place(), chart.host.panes[0]!.layers.length, chart.isTaken]).toEqual([
        null,
        [],
        0,
        false,
      ]);
    }
  });
});

describe('on the chart', () => {
  const from = TIMES[89]!;
  const initial = [{ id: 'anchoredVwap', from }] as const;
  // In the year of the bars, which their dates leave out then.
  beforeEach(() => void vi.setSystemTime(TIMES.at(-1)!));
  afterEach(() => void vi.useRealTimers());

  test('its row has the value under the crosshair, and nothing before its start', () => {
    const { texts } = chartWith({ initial });
    expect([texts(89), texts(90), texts(20)]).toEqual([
      ['$44', 'since Dec 24, 17:00'],
      ['$50', 'since Dec 24, 17:00'],
      ['since Dec 24, 17:00'],
    ]);
  });

  test('its first bar stays loaded', () => {
    const { chart } = chartWith({ initial });
    const layer = chart.host.panes[0]!.layers.at(-1)!;
    expect([from, from + 1].map((time) => layer.needsBefore!(time))).toEqual([false, true]);
  });

  test('older bars change nothing, and until its first bar is loaded they are asked for', () => {
    const { chart, value, row } = chartWith({ initial }, BARS.slice(92));
    expect([chart.history > 0, value(), row()?.note]).toEqual([true, null, undefined]);
    chart.paint({ bars: BARS.slice(80) });
    const before = value();
    chart.paint({ bars: BARS });
    expect([before, value()]).toEqual([before, before]);
    expect(chart.history).toBe(0);
  });

  test('after five pages it says when it starts, with a way there', () => {
    const { chart, row } = chartWith({ initial: [{ id: 'anchoredVwap', from: 1000 }] }, BARS.slice(50));
    for (let more = 1; more <= 5; more++) {
      chart.paint({ bars: BARS.slice(50 - more) });
    }
    expect(row()?.note?.text).toBe('starts at Jan 1, 1970, 00:00');
    row()!.actions![0]!.run(null as never);
    expect([row()!.actions![0]!.label, chart.shown]).toEqual(['Go to Jan 1, 1970, 00:00', [{ from: 1000 }]]);
    chart.isComplete = true;
    chart.paint({ bars: BARS.slice(40) });
    expect([row()?.note?.text, row()?.actions]).toEqual(['no bar at Jan 1, 1970, 00:00', []]);
  });

  test('a bar without a volume ends the line there, and the row says when', () => {
    const { row, value } = chartWith(
      { initial },
      BARS.map((bar, i) => (i === 95 ? flat(bar.time, 50) : bar)),
    );
    expect([row()?.note?.text, row()?.always, value()]).toEqual(['no volume at Dec 24, 23:00', true, null]);
  });

  test('a split that halves the prices and doubles the volumes halves it', () => {
    const { chart, value } = chartWith({ initial });
    const before = value()!;
    chart.paint({ bars: BARS.map(({ time, close, volume }) => flat(time, close / 2, volume! * 2)) });
    expect(value()).toBeCloseTo(before / 2, 10);
  });

  test('on another interval it stays where a bar begins there, and else says on which it was drawn', () => {
    const { chart, row, value } = chartWith({ initial: [{ ...initial[0], interval: '1h' }] });
    const every = (hours: number) => BARS.filter(({ time }) => (time / HOUR) % hours === 0).map((bar) => ({ ...bar }));
    chart.update({ interval: '4h' });
    chart.paint({ interval: '4h', bars: every(4) });
    expect([row()?.note?.text, value()]).toEqual(['drawn on 1h', null]);
    chart.update({ interval: '30m' });
    const halves = BARS.flatMap((bar) => [bar, { ...bar, time: bar.time + HOUR / 2 }]);
    chart.paint({ interval: '30m', bars: halves });
    expect([row()?.note, value() !== null]).toEqual([undefined, true]);
  });

  test('another symbol does not have it, and keeps it for the first one', () => {
    const { chart, api, place } = chartWith({ initial: [{ ...initial[0], symbolId: 'ACME' }] });
    const heard = vi.fn<() => void>();
    api.watch(heard);
    chart.state.set({ ...chart.state.current, symbol: 'OTHER', info: { ...chart.state.current.info!, id: 'OTHER' } });
    expect([place(), heard.mock.calls.length]).toEqual([[], 2]);
    api.add({ id: 'visible' });
    chart.state.set({ ...chart.state.current, symbol: 'ACME', info: { ...chart.state.current.info!, id: 'ACME' } });
    expect(place()).toEqual([from, null]);
  });

  test('a press on its line selects it, then its start can be moved, and Delete removes it', () => {
    const { chart, api, place } = chartWith({ initial });
    const {
      frames: [frame],
    } = (chart as unknown as { drawn: { frames: { y(price: number): number }[] } }).drawn;
    const start = [445, frame!.y(44)] as const;
    // Not selected yet: a drag moves the chart.
    chart.press(...start);
    expect(chart.drag([465, 20])).toBe(true);
    chart.click(...start);
    chart.press(...start);
    expect(chart.drag([465, 20])).toBe(false);
    expect(place()).toEqual([from]);
    chart.release(465, 20);
    expect(place()).toEqual([TIMES[91]]);
    chart.click(465, frame!.y(50));
    expect(chart.key('Delete')).toBe(true);
    expect(place()).toEqual([]);
    api.undo();
    expect(place()).toEqual([TIMES[91]]);
  });

  test('a drag that is broken off, and one of a study that has changed meanwhile, store nothing', () => {
    const { chart, api, place } = chartWith({ initial });
    chart.click(445, 240);
    const drag = () => {
      chart.press(445, 240);
      chart.drag([485, 20]);
    };
    drag();
    chart.cancel('escape');
    expect(place()).toEqual([from]);
    drag();
    api.change(api.active[0]!, { from: TIMES[5]! });
    chart.release(485, 20);
    expect(place()).toEqual([TIMES[5]]);
  });

  test('nothing can be picked or moved when the setting is fixed', () => {
    const { chart, api, use } = chartWith({ initial });
    chart.host.kept.setFixed(['volumeStudies.active']);
    use('anchoredVwap');
    chart.click(445, 240);
    chart.press(445, 240);
    expect([api.now.picking, chart.drag([485, 20]), chart.key('Delete')]).toEqual([null, true, false]);
  });
});

test('the api takes a place for it, and for no other', () => {
  const { api, place } = chartWith();
  const added = api.add({ id: 'anchoredVwap', from: TIMES[5]! });
  expect(added).toMatchObject({ from: TIMES[5], symbolId: 'ACME', interval: '1h' });
  api.change(added, { from: TIMES[7]! });
  expect(place()).toEqual([TIMES[7]]);
  expect(() => api.add({ id: 'anchoredVwap' } as never)).toThrow('needs "from"');
  expect(() => api.add({ id: 'visible', from: 1 } as never)).toThrow('"visible" has no "from"');
  expect(() => api.add({ id: 'anchoredVwap', from: 1, interval: '5x' as '5m' })).toThrow('Invalid interval');
  expect(() => api.use('visible' as 'anchoredVwap')).toThrow('nobody picks bars for "visible"');
  expect(place()).toEqual([TIMES[7]]);
});
