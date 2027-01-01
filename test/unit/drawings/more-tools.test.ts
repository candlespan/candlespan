// What a tool without a slope does on a chart: it has no need of a start that is loaded.
import { expect, test, vi } from 'vitest';
import {
  channel,
  fibonacci,
  horizontalLine,
  measure,
  rectangle,
  trendLine,
  verticalLine,
} from '../../../src/drawings.ts';
import { pickable } from '../../helpers/pickable.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const chartWith = () => new DrawingChart({ available: [trendLine, horizontalLine, rectangle, fibonacci] });
const at = (x: number, y: number) => ({
  x,
  y,
  value: 0,
  reach: 6,
  touch: false,
  index: 0,
  shift: false,
  ctrl: false,
  alt: false,
});
const hitsOf = (chart: DrawingChart, x: number, y: number) =>
  chart.host.panes[0]!.layers.flatMap((layer) => [layer.hit?.(at(x, y), undefined as never)].flat()).filter(
    (hit) => hit != null,
  );
const pointsOf = (chart: DrawingChart) => chart.api.now.drawings[0]!.drawing.points;
const EARLY = { ...LINE[0], time: TIMES[0]! - 1e12 };

test('a horizontal line: seen before the click, set with one, and it only goes up and down', () => {
  const chart = chartWith();
  chart.pick('horizontal-line');
  chart.over(300, 150);
  expect(chart.lines.map(({ points }) => points)).toEqual([[0, 150, 600, 150]]);
  expect(chart.texts).toEqual([['$50', 594, 139]]);
  chart.click(300, 150);
  expect([chart.isTaken, chart.api.now.tool, pointsOf(chart)[0]!.price]).toEqual([false, null, 50]);
  const { time } = pointsOf(chart)[0]!;
  // Far from its point, and to the side: its time stays.
  chart.pull([500, 150], [100, 75]);
  expect(pointsOf(chart)).toEqual([{ time, price: 55, interval: '1h' }]);
  expect(hitsOf(chart, 500, 75)[0]!.title).toBe('Horizontal line, $55');
});

test('a horizontal line whose bar is not loaded: no guess, no older bars, and its handle can be reached', () => {
  const chart = chartWith();
  const { key } = chart.api.add({ tool: 'horizontal-line', points: [{ ...EARLY, price: 50 }] });
  chart.api.select(key);
  chart.paint();
  expect(chart.history).toBe(0);
  expect(chart.lines[0]!.points).toEqual([0, 150, 600, 150]);
  expect(chart.lines[1]!.points).toEqual([300, 150, 300, 150]);
  chart.pull([300, 150], [350, 75]);
  expect(pointsOf(chart)).toEqual([{ ...EARLY, price: 55 }]);
  // Right of the last bar the place of every other one is a guess.
  chart.api.change(key, { points: [{ ...EARLY, time: TIMES[99]! + 1e9, price: 50 }] });
  chart.paint();
  expect(chart.lines[0]!.points).toEqual([0, 150, 600, 150]);
});

test('levels that go on from before the loaded bars are moved up and down, and keep their times', () => {
  const chart = chartWith();
  const points = LINE.map((point) => ({ ...point, time: point.time - 1e12 }));
  const { key } = chart.api.add({ tool: 'fibonacci', points, inputs: { extend: 'right' } });
  chart.api.select(key);
  chart.paint();
  // The level 0 is at 50.80, which is at 138. To the side there is nothing to count.
  chart.pull([300, 138], [250, 168]);
  expect(pointsOf(chart)).toEqual(points.map((point) => ({ ...point, price: expect.closeTo(point.price - 2, 5) })));
});

test('a rectangle: its edge can be grabbed, a press inside only selects, and a drag there moves the chart', () => {
  const chart = chartWith();
  chart.pick('rectangle');
  chart.pull([400, 200], [450, 100]);
  const [[upper, lower] = [[], []]] = chart.fills;
  expect([upper, lower]).toEqual([
    [405, expect.closeTo(100, 0), 455, expect.closeTo(100, 0)],
    [405, expect.closeTo(200, 0), 455, expect.closeTo(200, 0)],
  ]);
  chart.api.select(null);
  expect(hitsOf(chart, 420, 150)).toMatchObject([{ distance: 0, inside: true, drag: undefined, cursor: 'pointer' }]);
  expect(hitsOf(chart, 500, 150)).toEqual([]);
  chart.click(420, 150);
  expect(chart.api.now.selected).not.toBeNull();
  chart.press(420, 150);
  expect(chart.drag([420, 120])).toBe(true);
  const before = pointsOf(chart).map(({ price }) => price);
  chart.pull([420, 200], [420, 185]);
  expect(pointsOf(chart).map(({ price }) => price)).toEqual(before.map((price) => expect.closeTo(price + 1, 1)));
});

test('a box that starts before the bars goes on to the left, loads nothing, and can go up and down', () => {
  const chart = chartWith();
  const { key } = chart.api.add({
    tool: 'rectangle',
    points: [
      { ...EARLY, price: 45 },
      { ...LINE[1], price: 55 },
    ],
  });
  chart.api.select(key);
  chart.paint();
  expect([chart.history, chart.fills.length]).toEqual([0, 1]);
  expect(chart.fills[0]![0][0]).toBeLessThanOrEqual(-600);
  chart.pull([500, 75], [450, 60]);
  expect(pointsOf(chart)).toEqual([
    { ...EARLY, price: 46 },
    { ...LINE[1], price: 56 },
  ]);
});

test('a box can be taken at all four corners', () => {
  const chart = chartWith();
  chart.api.select(chart.api.add({ tool: 'rectangle', points: LINE }));
  chart.paint();
  // Two lines for each handle.
  expect(chart.lines).toHaveLength(4 + 8);
  chart.pull([445, 138], [465, 128]);
  chart.pull([545, 190.5], [525, 200.5]);
  expect(pointsOf(chart).map(({ time, price }) => [TIMES.indexOf(time), price])).toEqual([
    [91, 46.63],
    [97, 51.47],
  ]);
});

test('Fibonacci: seven levels with their prices', () => {
  const chart = chartWith();
  chart.api.add({ tool: 'fibonacci', points: LINE });
  chart.paint();
  expect(chart.lines).toHaveLength(8);
  // The price scale of these tests rounds nothing.
  expect(chart.texts.map(([text]) => text.replace(/(\.\d\d\d)\d+/, '$1'))).toEqual([
    '0 ($50.8)',
    '0.236 ($49.974)',
    '0.382 ($49.462)',
    '0.5 ($49.05)',
    '0.618 ($48.637)',
    '0.786 ($48.049)',
    '1 ($47.3)',
  ]);
});

test('a painted text belongs to its drawing: an order that it covers is not moved by a drag on it', () => {
  const chart = chartWith();
  const { key } = chart.api.add({ tool: 'horizontal-line', points: [{ ...LINE[0], price: 50 }] });
  // The line is at 150, the order at 139 and the middle of the text as well.
  const orders = pickable([{ name: 'order', value: 50 + 11 / 15, title: 'Order', guarded: true }]);
  chart.host.set([...chart.modules, orders]);
  chart.paint();
  expect(chart.texts).toEqual([['$50', 594, 139]]);
  chart.press(585, 139);
  expect([chart.drag([585, 100]), orders.seen]).toEqual([true, []]);
  chart.click(585, 139);
  expect([chart.lists, orders.seen, chart.api.now.selected]).toEqual([1, [], null]);
  // Left of the text the order is alone.
  chart.click(565, 139);
  expect([chart.lists, orders.seen.length]).toEqual([1, 1]);
  chart.host.set(chart.modules);
  chart.paint();
  chart.click(585, 139);
  expect(chart.api.now.selected).toBe(key);
});

test('the texts of the levels of Fibonacci and the one at a line can be grabbed too', () => {
  const chart = chartWith();
  chart.api.add({ tool: 'fibonacci', points: LINE });
  chart.paint();
  const [, x, y] = chart.texts[0]!;
  expect(hitsOf(chart, x + 20, y - 2)).toMatchObject([{ distance: 0 }]);
  chart.api.removeAll();
  chart.api.add({ tool: 'trend-line', points: LINE, inputs: { text: 'A support of last year' } });
  chart.paint();
  // The middle of the line is at 495, 164.25, and the text is 154 px wide.
  expect(hitsOf(chart, 425, 164)).toMatchObject([{ distance: 0, title: expect.stringContaining('Trend line') }]);
  expect(hitsOf(chart, 410, 164)).toEqual([]);
});

test('Fibonacci and a line with words that have scrolled out at the left leave nothing that is seen or takes a click', () => {
  const chart = chartWith();
  const early = [
    { time: TIMES[10]!, price: 45 },
    { time: TIMES[20]!, price: 55 },
  ];
  chart.api.add({ tool: 'fibonacci', points: early });
  chart.api.add({ tool: 'trend-line', points: early, inputs: { text: 'Support' } });
  chart.paint();
  expect([chart.lines, chart.texts]).toEqual([[], []]);
  // Where the label of the first level was, 9 px above it.
  chart.click(20, 75 - 9);
  expect(chart.api.now.selected).toBeNull();
});

test('a channel: the line is seen from the second place on, and the third one gives its width', () => {
  const chart = new DrawingChart({ available: [channel] });
  chart.pick('channel');
  chart.click(405, 200);
  chart.over(455, 100);
  expect(chart.lines[0]!.points.map(Math.round)).toEqual([405, 200, 455, 100]);
  chart.click(455, 100);
  chart.over(455, 160);
  expect(chart.lines.slice(0, 2).map(({ points }) => points.map(Math.round))).toEqual([
    [405, 200, 455, 100],
    [405, 260, 455, 160],
  ]);
  chart.click(455, 160);
  expect(chart.isTaken).toBe(false);
  const heights = () => chart.lines.slice(0, 2).map(({ points: [, from, , to] }) => Math.round(to! - from!));
  expect(heights()).toEqual([-100, -100]);
  // Its inside only selects, and has no line around it.
  expect(hitsOf(chart, 430, 180)).toMatchObject([{ inside: true, drag: undefined }]);
  expect(hitsOf(chart, 405, 230)).toMatchObject([{ inside: true }]);
  chart.pull([455, 100], [475, 60]);
  expect(heights()).toEqual([-140, -140]);
});

test('a vertical line stands at its time, whatever its price is', () => {
  const chart = new DrawingChart({ available: [verticalLine] });
  chart.pick('vertical-line');
  chart.click(445, 150);
  expect(chart.lines[0]!.points).toEqual([445, 0, 445, 300]);
  expect(hitsOf(chart, 445, 20)[0]!.title).toBe('Vertical line');
  chart.pull([445, 20], [495, 90]);
  expect(chart.lines[0]!.points).toEqual([495, 0, 495, 300]);
  // The keys move it to the side only.
  const { price } = pointsOf(chart)[0]!;
  chart.key('ArrowUp');
  chart.key('ArrowLeft');
  expect([chart.lines[0]!.points[0], pointsOf(chart)[0]!.price]).toEqual([485, price]);
  // Its price is far above the picture: what it is dragged by is still in it.
  const { key } = chart.api.now.drawings[0]!.drawing;
  chart.api.change(key, { points: [{ ...LINE[0], price: 900 }] });
  chart.paint();
  expect(chart.lines[1]!.points).toEqual([445, 150, 445, 150]);
});

test('measuring counts bars, and is not drawn while its first one is not loaded', () => {
  const chart = new DrawingChart({ available: [measure] });
  const { key } = chart.api.add({ tool: 'measure', points: [LINE[0], LINE[1]] });
  chart.paint();
  expect(chart.texts.map(([text]) => text)).toEqual(['+$3.5  (+7.40%)  Bars: 10']);
  chart.api.change(key, { points: [EARLY, LINE[1]] });
  chart.paint();
  expect([chart.texts, chart.history > 0]).toEqual([[], true]);
});
