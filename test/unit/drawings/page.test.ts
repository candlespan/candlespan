// What a page hears of the drawings and does with them.
import { expect, test, vi } from 'vitest';
import { layersOf } from '../../../src/chart/panes.ts';
import {
  drawings,
  horizontalLine,
  measure,
  regressionChannel,
  trendLine,
  verticalLine,
} from '../../../src/drawings.ts';
import type { NewPoint } from '../../../src/drawings/types.ts';
import type { Frame, Hit, PointerAt } from '../../../src/module-types.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const available = [trendLine, horizontalLine, verticalLine, measure];
const level = (price: number) => ({ tool: 'horizontal-line', points: [{ time: TIMES[90]!, price }] }) as const;
/** Two levels, at y 150 and 75. */
function withLevels() {
  const chart = new DrawingChart({ available });
  const [low, high] = [50, 55].map((price) => chart.api.add(level(price)).key) as [string, string];
  chart.paint();
  const hitAt = (y: number) =>
    layersOf(chart.host.panes[0]!).flatMap(
      (layer) => (layer.hit?.({ x: 200, y, reach: 6 } as PointerAt, {} as Frame) ?? []) as Hit[],
    )[0]!;
  return { chart, api: chart.api, low, high, hitAt };
}
const pointsOf = ({ api }: DrawingChart, i = 0) =>
  api.now.drawings[i]!.drawing.points.map(({ time, price }) => [TIMES.indexOf(time), price]);

test('whoever has stopped to watch hears nothing more', () => {
  const { api } = withLevels();
  const heard = vi.fn();
  const [end] = [api.watch(heard), api.watch(heard)];
  end();
  heard.mockClear();
  api.add(level(45));
  expect(heard).toHaveBeenCalledTimes(1);
});

test('the selected one is drawn in front, and where two lie on each other the front one is taken', () => {
  const { chart, api, low } = withLevels();
  const inFront = () => chart.lines.filter(({ points: [from, , to] }) => to! - from! === 600).at(-1)!.points[1];
  expect(inFront()).toBe(75);
  api.select(low);
  chart.paint();
  expect(inFront()).toBe(150);
  api.select(null);
  const { key } = api.add(level(50));
  chart.paint();
  chart.click(200, 150);
  expect(api.now.selected).toBe(key);
});

test('one that the trader has picked goes before what lies on it, one that the page has selected does not', () => {
  const { chart, api, low, high, hitAt } = withLevels();
  const isPicked = () => (chart.paint(), hitAt(150).selected);
  api.select(low);
  expect(isPicked()).toBe(false);
  chart.click(200, 150);
  expect(isPicked()).toBe(true);
  api.select(low);
  expect(isPicked()).toBe(true);
  api.select(high);
  api.select(low);
  expect(isPicked()).toBe(false);
});

test('"hide all" ends the selection, and showing them again leaves it', () => {
  const { api, low } = withLevels();
  api.select(low);
  api.hideAll(false);
  expect(api.now.selected).toBe(low);
  api.hideAll(true);
  expect(api.now.selected).toBeNull();
});

test('an undo selects the one that it has changed, and none if there were several', () => {
  const { api, low } = withLevels();
  api.change(low, { inputs: { width: 4 } });
  api.undo();
  expect(api.now.selected).toBe(low);
  api.removeAll();
  api.undo();
  expect([api.now.drawings.length, api.now.selected]).toEqual([2, null]);
});

test('the undo that was refused is no longer told after one that worked', () => {
  const module = drawings({ available, controls: false });
  const [one, other] = [new DrawingChart({}, module), new DrawingChart({}, module)];
  const first = one.api.add(level(50));
  one.api.add(level(55));
  other.api.change(one.api.now.drawings[0]!.drawing.key, { inputs: { width: 4 } });
  one.api.undo();
  expect(one.said).toBe('Not undone: changed somewhere else');
  one.api.undo();
  expect([one.said, one.api.now.drawings.some(({ drawing }) => drawing.key === first.key)]).toEqual([undefined, false]);
});

test('a chart that is gone stores nothing of what another one draws', () => {
  const module = drawings({ available, controls: false });
  const [one, other] = [new DrawingChart({}, module), new DrawingChart({}, module)];
  one.host.set([]);
  other.api.add(level(50));
  expect(one.saved).toEqual({});
});

test('a copy of a level stands below it at the same time, one of a vertical line beside it at the same price', () => {
  const { chart, api, high } = withLevels();
  api.copy(high);
  expect(pointsOf(chart)).toEqual([[90, 54.2]]);
  api.copy(api.add({ tool: 'vertical-line', points: [{ time: TIMES[90]!, price: 50 }] }));
  expect(pointsOf(chart)).toEqual([[91, 50]]);
});

test('a copy of what has no price stands at another bar, also where one bar is wide', () => {
  const chart = new DrawingChart({ available: [trendLine, verticalLine, regressionChannel] });
  const [from, to] = [90, 95].map((index) => ({ time: TIMES[index]!, price: 50 })) as [NewPoint, NewPoint];
  for (const barWidth of [10, 25, 60]) {
    chart.paint({ barWidth });
    chart.api.copy(chart.api.add({ tool: 'vertical-line', points: [from] }));
    expect(pointsOf(chart)).toEqual([[91, 50]]);
    chart.api.copy(chart.api.add({ tool: 'regression-channel', points: [from, to] }));
    expect(pointsOf(chart)).toEqual([
      [91, 50],
      [96, 50],
    ]);
  }
  // One with a price is below it, and needs no other bar.
  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  chart.api.copy(key);
  expect(pointsOf(chart)).toEqual([
    [89, 46.5],
    [99, 50],
  ]);
  // Where bars are narrow one of them could not be told from the other.
  chart.paint({ barWidth: 4 });
  chart.api.copy(chart.api.add({ tool: 'vertical-line', points: [from] }));
  expect(pointsOf(chart)).toEqual([[93, 50]]);
});

test('a copy of a line that lies before all bars is only lower: nobody can tell which bar is beside it', () => {
  const { api } = withLevels().chart;
  const points = LINE.map((point) => ({ ...point, time: point.time - 1e12 }));
  const copied = api.copy(api.add({ tool: 'trend-line', points })).points;
  // 12 px are 0.8.
  expect(copied).toEqual(points.map((point) => ({ ...point, price: expect.closeTo(point.price - 0.8, 5) })));
});

test('arrows that would take a point out of what is loaded move nothing, and with Ctrl they are not for a drawing', () => {
  const { chart, api } = withLevels();
  const { key } = api.add({ tool: 'trend-line', points: [{ time: TIMES[0]!, price: 47.3 }, LINE[1]] });
  api.select(key);
  expect(chart.key('ArrowLeft')).toBe(true);
  expect(pointsOf(chart)).toEqual([
    [0, 47.3],
    [99, 50.8],
  ]);
  expect(chart.key('ArrowUp', { ctrlKey: true })).toBe(false);
  expect(pointsOf(chart)).toEqual([
    [0, 47.3],
    [99, 50.8],
  ]);
  api.undo();
  expect(api.now.drawings).toHaveLength(2);
});

test('before the first bars: "keep it" keeps the bar of then, and a new drawing has none', () => {
  const { api } = new DrawingChart({ available });
  const early = new DrawingChart({ available });
  early.state.set({ ...early.state.current, symbol: 'NEW', info: { ...early.state.current.info!, id: 'NEW' } });
  const added = early.api.add(level(50));
  expect(added).not.toHaveProperty('lastBar');
  early.api.keepPrices(added);
  expect(early.api.now.drawings[0]!.drawing).toEqual(added);
  expect(api.add(level(50))).toHaveProperty('lastBar');
});

test('a tool that is taken out: what needs it throws, and a change of other options leaves the tool on', () => {
  const { chart, api, low } = withLevels();
  chart.pick('trend-line');
  api.update({ magnet: true });
  expect(api.now.tool).toBe('trend-line');
  api.update({ available: [trendLine, measure] });
  expect(api.now.tool).toBe('trend-line');
  for (const run of [() => api.copy(low), () => api.useAsDefault(low), () => api.edit(low)]) {
    expect(run).toThrow('There are: trend-line, measure');
  }
});

test('another interval may ask for five pages of its own', () => {
  const { chart, api } = withLevels();
  api.add({ tool: 'trend-line', points: [{ ...LINE[0], time: TIMES[0]! - 1e12 }, LINE[1]] });
  for (let older = 0; older <= 500; older += 100) {
    chart.paint({ older });
  }
  expect(chart.history).toBe(0);
  chart.paint({ interval: '15m' });
  expect(chart.history).toBeGreaterThan(0);
});

test('a measure that ends before the bars asks for no older ones', () => {
  const { chart, api } = withLevels();
  api.add({ tool: 'measure', points: LINE.map((point) => ({ ...point, time: point.time - 1e11 })) });
  chart.paint();
  expect(chart.history).toBe(0);
});

test('one with a price that a logarithm has no place for is not drawn there', () => {
  const chart = new DrawingChart({ available });
  chart.api.add({ tool: 'trend-line', points: [LINE[0], { ...LINE[1], price: -1 }] });
  chart.paint({ logarithmic: true });
  expect(chart.lines).toEqual([]);
  chart.paint({ logarithmic: false });
  expect(chart.lines).toHaveLength(1);
});
