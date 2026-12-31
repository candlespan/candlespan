// Where a point goes that is not simply below the pointer: the magnet, a finger that slides, and the keys.
import { expect, test, vi } from 'vitest';
import { drawings, horizontalLine, rectangle, trendLine } from '../../../src/drawings.ts';
import { heldPrice } from '../../../src/drawings/chart/magnet.ts';
import type { DrawingsOptions } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { frameOf, LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const chartWith = (options: Partial<DrawingsOptions> = {}) =>
  new DrawingChart({ available: [trendLine, horizontalLine, rectangle], magnet: true, ...options });
const pointsOf = (chart: DrawingChart, i = 0) =>
  chart.api.now.drawings[i]!.drawing.points.map(({ time, price }) => [TIMES.indexOf(time), price]);
const priceAt = (y: number) => Number(frameOf().value(y).toFixed(2));

test('the magnet takes the nearest price of the bar, 8 px away and no farther', () => {
  const frame = { ...frameOf(), bars: [{ time: 0, open: 50, high: 52, low: 49, close: 51 }] };
  const at = (price: number, away: number, magnet = 8) => heldPrice(0, { y: frame.y(price) + away, magnet }, frame);
  expect([at(52, -8), at(52, -8.1), at(49, 8), at(50, 2), at(51, -3), at(52, 0, 0)]).toEqual([
    52,
    null,
    49,
    50,
    51,
    null,
  ]);
  expect(heldPrice(1, { y: frame.y(50), magnet: 8 }, frame)).toBeNull();
});

test('Ctrl turns the magnet around, and Shift goes before it', () => {
  // Every bar of these tests stands at 50, which is y 150.
  const ctrl = { shift: false, ctrl: true, alt: false };
  for (const magnet of [true, false]) {
    const chart = chartWith({ magnet });
    chart.pick('trend-line');
    chart.click(445, 155);
    chart.click(545, 100);
    chart.press(445, magnet ? 150 : priceY(chart));
    chart.drag([455, 146, ctrl]);
    chart.release(455, 146);
    expect(pointsOf(chart)[0]).toEqual([90, magnet ? priceAt(146) : 50]);
  }
});
const priceY = (chart: DrawingChart) => frameOf().y(chart.api.now.drawings[0]!.drawing.points[0]!.price);

test('what the magnet holds is marked before the click', () => {
  const chart = chartWith();
  chart.pick('trend-line');
  chart.over(445, 155);
  expect(chart.lines.map(({ points }) => points)).toEqual([
    [445, 150, 445, 150],
    [445, 150, 445, 150],
  ]);
  chart.over(445, 100);
  expect(chart.lines).toEqual([]);
});

test('a finger that slides moves the crosshair from the last close, and the next tap counts there', () => {
  const chart = chartWith({ magnet: false });
  chart.pick('trend-line');
  chart.press(200, 250, true);
  expect(chart.drag([150, 220], [145, 210])).toBe(false);
  chart.release(145, 210);
  expect(chart.said).toBe('Tap anywhere to set the point');
  // Goes on from where it stands.
  chart.press(300, 50, true);
  chart.drag([250, 90]);
  chart.release(250, 90);
  expect(chart.api.now.points).toBe(0);
  chart.click(10, 10, true);
  expect([chart.api.now.points, chart.said]).toEqual([1, undefined]);
  // A tap counts where it is again.
  chart.click(545, 138, true);
  expect(pointsOf(chart)).toEqual([
    [89, 50],
    [99, 50.8],
  ]);
});

test('keys pick a tool, move the crosshair by a bar and a pixel, with Shift by ten, and set a point', () => {
  const chart = chartWith();
  expect(chart.key('†', { altKey: true, code: 'KeyT', ctrlKey: true })).toBe(false);
  expect(chart.key('†', { altKey: true, code: 'KeyT' })).toBe(true);
  expect(chart.api.now.tool).toBe('trend-line');
  expect(chart.lines.map(({ points }) => points[0])).toEqual([545, 545]);
  chart.key('ArrowLeft', { shiftKey: true });
  chart.key('ArrowDown', { shiftKey: true });
  chart.key('Enter');
  chart.key('Enter', { repeat: true });
  expect(chart.api.now.points).toBe(1);
  chart.key('ArrowRight');
  chart.key('ArrowUp');
  chart.key('Enter');
  expect([pointsOf(chart), chart.api.now.tool]).toEqual([
    [
      [89, 49.3],
      [90, 49.37],
    ],
    null,
  ]);
  expect(chart.key('R', { altKey: true, shiftKey: true, code: 'KeyR' })).toBe(true);
  expect(chart.api.now.tool).toBe('rectangle');
  // To the edge of the picture and no farther: five free bars right of the last one.
  for (let i = 0; i < 3; i++) {
    chart.key('ArrowRight', { shiftKey: true });
  }
  chart.key('Enter');
  expect(chart.api.now.points).toBe(1);
  expect(chart.lines.at(-1)!.points[0]).toBe(595);
});

test('arrows move the selected drawing, and a key that is held is one step of the undo', () => {
  const chart = chartWith();
  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  expect(chart.key('ArrowLeft')).toBe(false);
  chart.api.select(key);
  chart.paint();
  chart.key('ArrowLeft');
  for (const repeat of [false, true, true]) {
    chart.key('ArrowUp', { repeat });
  }
  expect(pointsOf(chart)).toEqual([
    [88, 47.51],
    [98, 51.01],
  ]);
  chart.api.undo();
  expect(pointsOf(chart)).toEqual([
    [88, 47.3],
    [98, 50.8],
  ]);
  const { key: level } = chart.api.add({ tool: 'horizontal-line', points: [{ time: TIMES[50]!, price: 50 }] });
  chart.api.select(level);
  chart.paint();
  chart.key('ArrowLeft');
  chart.key('ArrowDown');
  expect(pointsOf(chart)).toEqual([[50, 49.93]]);
});

test('keys: false leaves all of them to the page', () => {
  const chart = chartWith({ keyboard: false });
  chart.api.select(chart.api.add({ tool: 'trend-line', points: LINE }));
  expect([
    chart.key('t', { altKey: true, code: 'KeyT' }),
    chart.key('Delete'),
    chart.key('z', { ctrlKey: true }),
  ]).toEqual([false, false, false]);
});

test('charts with the same module show the same drawings, each with an undo of its own', () => {
  const module = drawings({ available: [trendLine], controls: false });
  const [one, other, alone] = [new DrawingChart({}, module), new DrawingChart({}, module), chartWith()];
  const { key } = one.api.add({ tool: 'trend-line', points: LINE });
  expect([other.api.now.drawings, alone.api.now.drawings.length]).toEqual([one.api.now.drawings, 0]);
  expect([one.api.now.canUndo, other.api.now.canUndo, other.api.now.selected]).toEqual([true, false, null]);
  other.api.change(key, { inputs: { width: 5 } });
  expect(one.api.now.drawings[0]!.drawing.inputs.width).toBe(5);
  other.api.redo();
  expect(other.said).toBeUndefined();
  // It would take away what was changed over there.
  one.api.undo();
  expect([one.api.now.drawings.length, one.said]).toEqual([1, 'Not undone: changed somewhere else']);
  other.api.undo();
  expect(one.api.now.drawings[0]!.drawing.inputs.width).toBe(2);
  one.api.remove(key);
  expect([other.api.now.drawings, one.said]).toEqual([[], undefined]);
  one.host.set([]);
  other.api.add({ tool: 'trend-line', points: LINE });
  expect(other.api.now.drawings).toHaveLength(1);
});

test('a second finger, or a finger that got lost, ends the aiming: the next tap counts where it is', () => {
  const chart = chartWith({ magnet: false });
  chart.pick('trend-line');
  chart.press(200, 250, true);
  chart.drag([150, 200]);
  chart.cancel('pointer');
  expect([chart.said, chart.lines]).toEqual([undefined, []]);
  chart.click(445, 190.5, true);
  expect(chart.api.now.points).toBe(1);
  chart.press(200, 250, true);
  chart.drag([300, 200]);
  chart.release(300, 200);
  // What was aimed before it stays, and only this last move is taken back.
  chart.press(200, 250, true);
  chart.drag([100, 100]);
  chart.cancel('pointer');
  chart.click(20, 20, true);
  expect(pointsOf(chart)).toEqual([
    [89, 47.3],
    [99, expect.closeTo(50.63, 2)],
  ]);
});
