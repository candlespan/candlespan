// The line of least squares through the closes between two bars, and one on both sides of it.
import { describe, expect, test, vi } from 'vitest';
import { defineDrawing, regressionChannel } from '../../../src/drawings.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

/** Bar 95 stands at x 505 and bar 99 at 545. A price is 15 px high, and 60 stands at 0. */
const barsWith = (...closes: number[]): Bar[] => TIMES.map((time, i) => bar(time, closes[i - 95] ?? 50));
const CLOSES = [50, 52, 51, 55, 57] as const;

// Worked out as exact fractions in another language, by the sums of squares and products: 49.6 + 1.7 per bar, and the root of 1.02.
const [START, END, DEVIATION] = [49.6, 56.4, Math.sqrt(1.02)];
const y = (price: number) => expect.closeTo((60 - price) * 15, 6);

const pointAt = (index: number, price = 45) =>
  ({ time: TIMES[index] ?? TIMES[99]! + (index - 99) * 3_600_000, price, interval: '1h' }) as const;
const chartWith = (inputs = {}, points = [pointAt(95), pointAt(99, 41)] as const, bars = barsWith(...CLOSES)) => {
  const chart = new DrawingChart({ available: [regressionChannel] });
  chart.paint({ bars });
  const { key } = chart.api.add({ tool: 'regression-channel', points, inputs });
  chart.paint();
  return { chart, key, lines: () => chart.lines.map(({ points }) => points) };
};
const sidesAt = (from: number, to: number, prices: readonly [number, number], away: number) =>
  [0, away, -away].map((side) => [
    expect.closeTo(from, 6),
    y(prices[0] + side),
    expect.closeTo(to, 6),
    y(prices[1] + side),
  ]);

test('its three lines and the area between them, wherever its points were set', () => {
  const { lines, chart } = chartWith();
  expect(lines()).toEqual(sidesAt(505, 545, [START, END], 2 * DEVIATION));
  expect(chart.fills).toEqual([
    [
      [505, y(START + 2 * DEVIATION), 545, y(END + 2 * DEVIATION)],
      [505, y(START - 2 * DEVIATION), 545, y(END - 2 * DEVIATION)],
    ],
  ]);
});

test('drawn from right to left it is the same one', () => {
  const { lines } = chartWith({}, [pointAt(99), pointAt(95)]);
  expect(lines()).toEqual(sidesAt(505, 545, [START, END], 2 * DEVIATION));
});

test('drawn from right to left each end still moves its own point', () => {
  const { chart, key } = chartWith({}, [pointAt(99), pointAt(95)]);
  chart.api.select(key);
  chart.paint();
  chart.pull([545, 54], [535, 54]);
  expect(chart.api.now.drawings[0]!.drawing.points.map(({ time }) => TIMES.indexOf(time))).toEqual([98, 95]);
});

test('other deviations, also with a comma', () => {
  for (const deviations of ['1.5', '1,5']) {
    expect(chartWith({ deviations }).lines()).toEqual(sidesAt(505, 545, [START, END], 1.5 * DEVIATION));
  }
  expect(() => chartWith({ deviations: '1 2' })).toThrow('"deviations" has to be 1 to 1 numbers');
});

test('on to the right with the same slope, up to the end of the plot', () => {
  // 44.6 + 0.7 per bar: 95 px or 9.5 bars after its start.
  const { lines } = chartWith({ extend: 'right' }, undefined, barsWith(44, 46, 45, 49, 46));
  expect(lines()).toEqual(sidesAt(505, 600, [44.6, 44.6 + 0.7 * 9.5], 2 * Math.sqrt(1.82)));
  expect(() => chartWith({ extend: 'both' })).toThrow('one of none, right');
});

describe('it follows its bars', () => {
  // 20, 30, 25, 45 and 30 fifths: 44.6 + 0.7 per bar.
  test('one that is corrected, and the price of now', () => {
    const { chart, lines } = chartWith();
    chart.paint({ bars: barsWith(44, 46, 45, 49, 46) });
    expect(lines()).toEqual(sidesAt(505, 545, [44.6, 47.4], 2 * Math.sqrt(1.82)));
  });

  test('new ones, where it ends in the future: dotted up to its end', () => {
    const { chart } = chartWith({}, [pointAt(95), pointAt(101)]);
    const starts = () => chart.lines.map(({ points }) => [points[0], points[1]]);
    expect(starts()).toEqual([
      [505, y(START)],
      [505, y(START + 2 * DEVIATION)],
      [505, y(START - 2 * DEVIATION)],
    ]);
  });
});

test('two bars in the future have no closes: only the two places are seen, and can be moved', () => {
  const { lines, chart } = chartWith({}, [pointAt(100), pointAt(102)]);
  expect(lines().map(([x]) => x)).toEqual([555, 575]);
  expect(chart.fills).toEqual([]);
});

test('a start that is not loaded: nothing is drawn, and older bars are asked for', () => {
  const { lines, chart } = chartWith(
    {},
    [pointAt(-2000), pointAt(99)].map((point, i) => (i ? point : { ...point, time: TIMES[0]! - 1e9 })) as never,
  );
  expect([lines(), chart.fills, chart.history > 0]).toEqual([[], [], true]);
});

test('on a logarithm it stands at its prices everywhere, and not only at its ends', () => {
  const { chart } = chartWith(
    { deviations: '1' },
    [pointAt(60), pointAt(99)],
    TIMES.map((time, i) => bar(time, i < 60 ? 50 : 41 + (i - 60) * (18 / 39))),
  );
  chart.paint({ logarithmic: true });
  const middle = chart.lines.filter((_, i) => i % 3 === 0).map(({ points }) => points);
  // From 41 at x 155 to 59 at x 545: ln(60 / price) / ln(60 / 40) of the height.
  const heightAt = (x: number) => (300 * Math.log(60 / (41 + ((x - 155) / 390) * 18))) / Math.log(60 / 40);
  expect([middle[0]![0], middle.at(-1)![2]]).toEqual([155, 545]);
  for (const [x0, y0, x1, y1] of middle as number[][]) {
    expect([y0, y1, (y0! + y1!) / 2]).toEqual([
      expect.closeTo(heightAt(x0!), 6),
      expect.closeTo(heightAt(x1!), 6),
      expect.closeTo(heightAt((x0! + x1!) / 2), 0),
    ]);
  }
});

test('by hand: it is seen from the second bar on, and its handles stand on the line', () => {
  const chart = new DrawingChart({ available: [regressionChannel] });
  chart.paint({ bars: barsWith(...CLOSES) });
  chart.pick('regression-channel');
  chart.click(505, 20);
  chart.over(545, 280);
  expect(chart.lines.slice(0, 3).map(({ points }) => points)).toEqual(sidesAt(505, 545, [START, END], 2 * DEVIATION));
  chart.click(545, 280);
  expect(chart.isTaken).toBe(false);
  const places = () =>
    chart.lines
      .slice(3)
      .filter((_, i) => i % 2 === 0)
      .map(({ points: [x, height] }) => [x, height]);
  expect(places()).toEqual([
    [505, y(START)],
    [545, y(END)],
  ]);
  // The one at the right goes one bar to the left. Up and down says nothing.
  chart.pull([545, 54], [535, 200]);
  const [{ drawing } = { drawing: undefined }] = chart.api.now.drawings;
  expect(drawing!.points.map(({ time }) => TIMES.indexOf(time))).toEqual([95, 98]);
  // 50, 52, 51 and 55: 49.9 + 1.4 per bar.
  expect(places()).toEqual([
    [505, y(49.9)],
    [535, y(54.1)],
  ]);
  chart.api.undo();
  chart.paint();
  expect(places()).toEqual([
    [505, y(START)],
    [545, y(END)],
  ]);
});

test('a split changes its bars and so the channel: nothing says that its prices are old ones', async () => {
  const { chart } = chartWith();
  chart.paint({ bars: barsWith(...CLOSES.map((close) => close / 2)) });
  await Promise.resolve();
  expect(chart.api.now.drawings.map(({ prices }) => prices)).toEqual(['same']);
  expect(chart.texts.filter(([text]) => text === 'Prices have changed')).toEqual([]);
});

test('on a logarithm it falls below zero farther right: what can be seen of it stays', () => {
  const { chart, lines } = chartWith(
    { extend: 'right' },
    [pointAt(45), pointAt(46)],
    TIMES.map((time, i) => bar(time, i === 45 ? 59 : i === 46 ? 31 : 50)),
  );
  chart.paint({ logarithmic: true });
  // From 59 at x 5 with 2.8 less for each px, so it leaves the prices of the pane at 40, x 11.79.
  const ends = lines().filter(([x]) => x! < 11.79);
  expect(ends[0]).toEqual([
    5,
    expect.closeTo((300 * Math.log(60 / 59)) / Math.log(60 / 40), 6),
    expect.any(Number),
    expect.any(Number),
  ]);
  expect(Math.max(...ends.map(([, , x]) => x!))).toBeGreaterThan(11.79);
  expect(chart.lines.every(({ points }) => Array.from(points).every(Number.isFinite))).toBe(true);
  expect(chart.lines.length).toBeLessThan(300);
});

test('a price that stands still has no slope and no deviation, also a very large one', () => {
  const price = 1e12 + 0.01;
  const bars = TIMES.map((time) => bar(time, price));
  const input = {
    points: [
      [0, 0],
      [99, 0],
    ],
    prices: [0, 0],
    bars: [0, 99],
    barAt: (i: number) => bars[i],
    y: (at: number) => at,
    width: 600,
    height: 300,
  } as const;
  const inputs = { color: '#000000', width: 2, style: 'solid', extend: 'none', deviations: '2' } as const;
  const words = { text: String, format: String, percent: String, number: String };
  const shapes = regressionChannel.shapes({ ...input, inputs, ...words });
  expect(shapes.flatMap((shape) => ('line' in shape ? [shape.line] : []))).toEqual(
    Array(3).fill([
      [0, price],
      [99, price],
    ]),
  );
});

test('bars are read once: none that is not there yet, none again for the handles or while the chart is moved', () => {
  let reads = 0;
  const bars = barsWith(...CLOSES).map(({ close, ...each }) => ({
    ...each,
    get close() {
      return (reads++, close);
    },
  }));
  const { chart } = chartWith({}, [pointAt(95), pointAt(1_000_099)], bars);
  expect(reads).toBe(5);
  chart.paint();
  expect(reads).toBe(5);
});

test('a handle goes to another bar on a logarithm too, whatever price was clicked there', () => {
  const { chart, key } = chartWith({}, [pointAt(95, 0), pointAt(99, 0)], barsWith());
  chart.api.select(key);
  chart.paint({ logarithmic: true });
  const height = (300 * Math.log(60 / 50)) / Math.log(60 / 40);
  chart.pull([545, height], [535, height + 40]);
  // All of it goes along at its line.
  chart.pull([520, height], [510, height + 40]);
  expect(chart.api.now.drawings[0]!.drawing.points).toEqual([pointAt(94, 0), pointAt(97, 0)]);
});

test('a tool that says too few places for its points keeps those that were set', () => {
  const short = defineDrawing({ ...regressionChannel, id: 'short', pointsAt: (() => []) as never });
  const chart = new DrawingChart({ available: [short] });
  chart.api.select(chart.api.add({ tool: 'short', points: [pointAt(95), pointAt(99)] }));
  chart.paint();
  expect([chart.errors, chart.lines.length]).toEqual([[], 3 + 2 * 2]);
});
