// A split changes all prices of the past. A drawing stays where it is, and says so.
import { expect, test, vi } from 'vitest';
import { ChangedPrices } from '../../../src/drawings/chart/changed-prices.ts';
import { bar } from '../../helpers/bars.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const start = () => {
  const chart = new DrawingChart();
  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  chart.paint();
  return { chart, key };
};
/** Of each drawing, the front one first, and how often the plot says it. */
const says = (chart: DrawingChart) => [
  chart.api.now.drawings.map(({ prices }) => prices).join(),
  chart.texts.filter(([text]) => text === 'Prices have changed').length,
];
/** Whoever watches hears of other bars after them. */
const load = async (chart: DrawingChart, options: Parameters<DrawingChart['paint']>[0]) => {
  chart.paint(options);
  await Promise.resolve();
};

test('a new drawing keeps the last bar, and a new price or older bars say nothing against it', async () => {
  const { chart } = start();
  expect(chart.api.now.drawings[0]!.drawing.lastBar).toEqual({ time: TIMES[99], interval: '1h', open: 50 });
  expect(says(chart)).toEqual(['same', 0]);
  await load(chart, { older: 50 });
  await load(chart, { close: 51.4 });
  expect(says(chart)).toEqual(['same', 0]);
});

test.each([
  ['2 for 1', 25],
  ['3 for 2', 33.33],
  ['11 for 10', 45.45],
  ['the other way', 100],
])('a split, %s: the points stay, and whoever watches hears of it', async (_, close) => {
  const { chart } = start();
  const heard = vi.fn();
  chart.api.watch(heard);
  await load(chart, { close, older: 1 });
  expect(says(chart)).toEqual(['changed', 1]);
  // At once, and when they have changed.
  expect(heard).toHaveBeenCalledTimes(2);
  expect(chart.api.now.drawings[0]!.drawing.points).toEqual(LINE);
});

test('only "Keep it as it is" ends it: a move, new points and a copy do not, and the undo brings it back', async () => {
  const { chart, key } = start();
  await load(chart, { close: 45, older: 1 });
  chart.api.change(key, { points: LINE.map((point) => ({ ...point, price: 45 })) });
  const copy = chart.api.copy(key);
  chart.paint();
  expect(says(chart)).toEqual(['changed,changed', 2]);
  chart.api.keepPrices(key);
  chart.paint();
  expect(says(chart)).toEqual(['changed,same', 1]);
  expect(chart.api.now.drawings[1]!.drawing.points[0]!.price).toBe(45);
  chart.api.keepPrices(copy);
  expect(says(chart)[0]).toBe('same,same');
  chart.api.undo();
  expect(says(chart)[0]).toBe('changed,same');
  expect(() => chart.api.keepPrices('gone')).toThrow(RangeError);
});

test('where the bar of then is not loaded nobody knows, but what was found stays', async () => {
  const { chart } = start();
  const later = TIMES.map((time) => time + 200 * 3_600_000);
  await load(chart, { times: later, close: 45 });
  expect(says(chart)).toEqual(['unknown', 0]);
  await load(chart, { times: TIMES });
  await load(chart, { times: later });
  expect(chart.api.now.drawings[0]!.prices).toBe('changed');
});

test.each([
  undefined,
  5,
  {},
  { time: 1, open: 'x', interval: '1h' },
  { time: 1, open: 50, interval: 'soon' },
  { time: TIMES[99], open: null, interval: '1h' },
  { time: TIMES[99], open: 50, interval: 'soon' },
])('a stored bar of then that nobody can read, %j: it is drawn, and nobody knows', (lastBar) => {
  const { chart, key } = start();
  const drawing = { key, symbolId: 'ACME', tool: 'trend-line', points: LINE, inputs: {}, lastBar };
  chart.host.kept.replace(JSON.parse(JSON.stringify({ person: { drawings: { all: [drawing] } } })))();
  chart.paint();
  expect([says(chart), chart.lines.length > 0, chart.errors]).toEqual([['unknown', 0], true, []]);
});

test('a bar of then with a time that no date can hold says nothing, also on the clock of New York', () => {
  const chart = new DrawingChart();
  const info = { ...chart.state.current.info!, timezone: 'America/New_York' };
  const prices = new ChangedPrices();
  prices.update({
    bars: [bar(TIMES[0]!, 50)],
    symbol: info,
    interval: '1h',
    complete: true,
    changedFrom: 0,
    waited: 0,
  });
  // Nanoseconds.
  const lastBar = { time: 1.7e18, open: 50, interval: '1h' } as const;
  expect(prices.since({ symbolId: 'ACME', lastBar })).toBe('unknown');
});

test('the drawings of the next symbol are not measured by the bars of the one before', async () => {
  const { chart } = start();
  const other = {
    key: 'other',
    symbolId: 'OTHER',
    tool: 'trend-line',
    points: LINE,
    inputs: {},
    lastBar: { time: TIMES[99], interval: '1h', open: 5 },
  };
  chart.host.kept.replace(JSON.parse(JSON.stringify({ person: { drawings: { all: [other] } } })))();
  const heard: string[] = [];
  chart.api.watch(() => void heard.push(says(chart)[0] as string));
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, symbol: 'OTHER', info: { ...info!, id: 'OTHER' } });
  expect(heard).toEqual(['', 'unknown']);
});

test('once the last older bars are there, a first bar that is only a part of its day counts too', async () => {
  const chart = new DrawingChart();
  chart.paint({ times: TIMES.slice(9) });
  const drawing = {
    key: 'day',
    symbolId: 'ACME',
    tool: 'trend-line',
    points: LINE,
    inputs: {},
    lastBar: { time: Date.UTC(2026, 11, 21), interval: '1D', open: 25 },
  };
  chart.host.kept.replace(JSON.parse(JSON.stringify({ person: { drawings: { all: [drawing] } } })))();
  chart.paint();
  expect(says(chart)[0]).toBe('unknown');
  chart.isComplete = true;
  await load(chart, {});
  expect(says(chart)[0]).toBe('changed');
});

test.each([
  ['in the middle of what is seen, below it', [89, 47.3], [99, 50.8], [495, 182.25]],
  ['above it at the bottom', [89, 41], [99, 41], [495, 267]],
  ['one side of it is out of the picture', [99, 50], [119, 50], [572.5, 168]],
  ['drawn from right to left', [119, 50], [99, 50], [572.5, 168]],
  ['straight up', [89, 45], [89, 55], [445, 168]],
  ['all of it above the picture', [89, 70], [99, 70], null],
  ['all of it below the picture', [89, 30], [99, 30], null],
  ['all of it right of the picture', [109, 50], [119, 50], null],
])('where it says that prices have changed: %s', async (_, from, to, place) => {
  const { chart, key } = start();
  const points = [from, to].map(([index, price]) => ({ time: TIMES[0]! + index! * 3_600_000, price: price! }));
  chart.api.change(key, { points });
  await load(chart, { close: 25, older: 1 });
  const said = chart.texts.find(([text]) => text === 'Prices have changed');
  expect(said?.slice(1).map((each) => Math.round(Number(each) * 100) / 100) ?? null).toEqual(place);
});
