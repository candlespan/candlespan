// What the page can read: the numbers of an indicator, and when it hears of them.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  defineIndicator,
  sma,
  type Available,
  type IndicatorValues,
  type IndicatorsApi,
} from '../../../src/indicators.ts';
import type { Bar } from '../../../src/types.ts';
import { fakeLater } from '../../helpers/fake-later.ts';
import { bar } from '../../helpers/bars.ts';
import { IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const MINUTE = 60_000;
/** One per minute. */
const barsOf = (...closes: number[]): Bar[] => closes.map((close, i) => bar(i * MINUTE, close));

/** A chart with an SMA of 2 and what else is in `available`, and what a listener of its first indicator has heard. */
function setup(id = 'sma', ...available: Available[]) {
  const chart = new IndicatorChart(
    indicators<Available>({
      available: [sma, ...available],
      initial: [{ id, inputs: id === 'sma' ? { length: 2 } : {} }],
    }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  const [item] = api.active;
  const heard: string[] = [];
  const write = ({ time, closed, values }: IndicatorValues) =>
    `${time / MINUTE} ${closed ? 'closed' : 'open'} ${Object.values(values).join()}`;
  const frame = (bars: readonly Bar[]) => {
    chart.frame({ bars });
    vi.advanceTimersByTime(0);
    return heard.splice(0);
  };
  return {
    chart,
    api,
    item: item!,
    heard,
    frame,
    write,
    listen: () => api.watchValues(item!, (values) => void heard.push(write(values))),
  };
}

test('valuesOf: the newest bar, with the inputs of now, and null without any', () => {
  const { api, item, frame } = setup();
  expect(api.valuesOf(item)).toBeNull();
  frame(barsOf(1, 3));
  expect(api.valuesOf(item)).toEqual({ time: MINUTE, closed: false, values: { value: 2 } });
  frame([...barsOf(1, 3), { ...bar(2 * MINUTE, 5), closed: true }]);
  expect(api.valuesOf(item)).toEqual({ time: 2 * MINUTE, closed: true, values: { value: 4 } });
  api.change(item, { inputs: { length: 3 } });
  expect(api.valuesOf(item)!.values).toEqual({ value: 3 });
  api.change(item, { inputs: { length: 9 } });
  expect(api.valuesOf(item)!.values).toEqual({ value: null });
  api.update({ denied: { sma: 'Not for your account' } });
  expect(api.valuesOf(item)).toBeNull();
  api.remove(item);
  expect(api.valuesOf(item)).toBeNull();
});

test('a mark says its text', () => {
  const inputs = { color: { type: 'color', label: 'Color', default: '#112233' } } as const;
  const rises = defineIndicator({
    id: 'rises',
    name: 'Rises',
    inputs,
    pane: 'main',
    warmup: () => 0,
    plots: { up: { type: 'mark', color: 'color', place: 'above' } },
    calculate: (bars) => ({ up: bars.map(({ close }, i) => (close > (bars[i - 1]?.close ?? close) ? 'Up' : null)) }),
  });
  const { api, item, frame } = setup('rises', rises);
  frame(barsOf(1, 3));
  expect(api.valuesOf(item)!.values).toEqual({ up: 'Up' });
  frame(barsOf(3, 1));
  expect(api.valuesOf(item)!.values).toEqual({ up: null });
});

test('watchValues: the values of now, each change once, and the end of a bar before the next one', () => {
  const { frame, heard, listen, api, item } = setup();
  frame(barsOf(1, 3));
  const end = listen();
  expect(heard).toEqual([]);
  expect(frame(barsOf(1, 3))).toEqual(['1 open 2']);
  expect(frame(barsOf(1, 3))).toEqual([]);
  expect(frame(barsOf(1, 5))).toEqual(['1 open 3']);
  // The last price of bar 1 and the first one of bar 2 in one frame.
  expect(frame(barsOf(1, 7, 9))).toEqual(['1 closed 4', '2 open 8']);
  // The feed says itself that it has closed, and nobody hears of that again.
  expect(frame([...barsOf(1, 7), { ...bar(2 * MINUTE, 9), closed: true }])).toEqual(['2 closed 8']);
  expect(frame(barsOf(1, 7, 9, 11))).toEqual(['3 open 10']);
  api.change(item, { inputs: { length: 3 } });
  expect(frame(barsOf(1, 7, 9, 11))).toEqual(['3 open 9']);
  end();
  expect(frame(barsOf(1, 7, 9, 12))).toEqual([]);
});

test('many bars at once: the end of the one that was open, and of the last two', () => {
  const { frame, listen } = setup();
  listen();
  expect(frame(barsOf(1, 3))).toEqual(['1 open 2']);
  expect(frame(barsOf(1, 3, 5, 7, 9, 11, 13))).toEqual(['1 closed 2', '4 closed 8', '5 closed 10', '6 open 12']);
});

test('one call that fails while a bar ends does not take the end of that bar away', async () => {
  const { study, calls } = fakeLater({ runs: 'price' });
  const { api, item, frame, listen, heard } = setup('flow', study);
  /** The value at each bar is its close. */
  const answer = async () => {
    const { request, answer } = calls.at(-1)!;
    answer({ type: 'values', values: { value: request.bars.map(({ close }) => close) }, warmup: 0 });
    await vi.advanceTimersByTimeAsync(0);
    return heard.splice(0);
  };
  listen();
  frame(barsOf(1, 2, 75));
  expect(await answer()).toEqual(['2 open 75']);
  frame(barsOf(1, 2, 60));
  calls.at(-1)!.fail(new Error('503'));
  await vi.advanceTimersByTimeAsync(0);
  expect([heard, api.valuesOf(item)]).toEqual([[], null]);
  frame(barsOf(1, 2, 60, 61));
  expect(await answer()).toEqual(['2 closed 60', '3 open 61']);
});

test('nobody hears of a value once the chart is gone', () => {
  const { chart, heard, listen } = setup();
  listen();
  chart.frame({ bars: barsOf(1, 3) });
  chart.fake.host.set([]);
  vi.advanceTimersByTime(1000);
  expect(heard).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

test('another symbol: nothing until its bars are there, and no end of a bar of the old one', () => {
  const { chart, api, item, frame, listen } = setup();
  listen();
  frame(barsOf(1, 3));
  chart.fake.update({ symbol: 'MSFT' });
  expect(api.valuesOf(item)).toBeNull();
  expect(frame(barsOf(10, 20, 30))).toEqual(['2 open 25']);
});

test('a study that answers later: the bar that its answer is about', async () => {
  const { study, calls } = fakeLater({ runs: 'close' });
  const { api, item, frame, listen, heard } = setup('flow', study);
  listen();
  expect(frame(barsOf(1, 2, 3, 4))).toEqual([]);
  calls[0]!.answer({ type: 'values', values: { value: [5, 6, 7] }, warmup: 0 });
  await vi.advanceTimersByTimeAsync(0);
  expect(heard).toEqual(['2 closed 7']);
  expect(api.valuesOf(item)).toEqual({ time: 2 * MINUTE, closed: true, values: { value: 7 } });
});

test('a study that follows the price: a value from the middle of a bar is never told as that of the closed bar', async () => {
  const { study, calls } = fakeLater({ runs: 'price' });
  const { api, item, frame, listen, heard } = setup('flow', study);
  /** The value at each bar is its close. */
  const answer = async () => {
    const { request, answer } = calls.at(-1)!;
    answer({ type: 'values', values: { value: request.bars.map(({ close }) => close) }, warmup: 0 });
    await vi.advanceTimersByTimeAsync(0);
    return heard.splice(0);
  };
  listen();
  frame(barsOf(1, 2, 75));
  expect(await answer()).toEqual(['2 open 75']);
  // The bar ends at 60, and the next one opens before the study has answered for that.
  expect(frame(barsOf(1, 2, 60, 61))).toEqual([]);
  expect(api.valuesOf(item)).toMatchObject({ closed: false, values: { value: 75 } });
  expect(await answer()).toEqual(['2 closed 60', '3 open 61']);
});

test('a listener that throws is reported, and the others hear of it. One that is ended meanwhile hears nothing', () => {
  const { chart, api, item, frame, listen } = setup();
  let end = () => {};
  api.watchValues(item, () => {
    end();
    throw new Error('no');
  });
  listen();
  end = api.watchValues(item, () => expect.unreachable());
  expect(frame(barsOf(1, 3))).toEqual(['1 open 2']);
  expect(chart.errors).toEqual(['Module "indicators": A listener of "watchValues" threw: no']);
});

test('it stays with an item that is removed and comes back, and refuses what is none', () => {
  const { api, item, frame, listen } = setup();
  listen();
  frame(barsOf(1, 3));
  api.remove(item);
  expect(frame(barsOf(1, 5))).toEqual([]);
  expect(() => api.watchValues(item, () => {})).toThrow('not on the chart any more');
  api.undo();
  expect(frame(barsOf(1, 5))).toEqual(['1 open 3']);
  expect(() => api.watchValues(item, 5 as never)).toThrow('"watchValues" needs a function, got number');
  expect(() => api.valuesOf({} as never)).toThrow('this is no item of "active"');
});
