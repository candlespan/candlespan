// A tool with `maxPoints`: the trader says when it has enough points.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defineDrawing, trendLine } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const color = '#8b5cf6';
/** 2 to 4 points, one line from each to the next one. */
const steps = defineDrawing({
  id: 'acme/steps',
  name: 'Steps',
  points: 2,
  maxPoints: 4,
  inputs: {},
  shapes: ({ points }) => points.slice(1).map((point, i) => ({ line: [points[i]!, point], color })),
});
const at = (bar: number, price: number) => ({ time: TIMES[bar]!, price, interval: '1h' }) as const;
const pointsOf = (chart: DrawingChart, i = 0) =>
  chart.api.now.drawings[i]!.drawing.points.map(({ time, price }) => [TIMES.indexOf(time), price]);
const withSteps = () => {
  const chart = new DrawingChart({ available: [steps, trendLine] });
  chart.pick('acme/steps');
  return chart;
};
const SET = [
  [80, 50],
  [85, 55],
  [90, 50],
];
/** The first three points of `SET`. */
const three = (chart: DrawingChart) => {
  chart.click(355, 150);
  chart.click(405, 75);
  chart.click(455, 150);
};

test('a click adds a point, and the one at the last point ends it', () => {
  const chart = withSteps();
  chart.click(355, 150);
  // The second click of a double click: one point is too few.
  chart.click(356, 151);
  expect(chart.api.now).toMatchObject({ tool: 'acme/steps', points: 1 });
  chart.click(405, 75);
  chart.click(455, 150);
  expect(chart.api.now).toMatchObject({ points: 3, drawings: [] });
  chart.over(500, 105);
  expect(chart.lines.slice(0, 3).map(({ points }) => points)).toEqual([
    [355, 150, 405, 75],
    [405, 75, 455, 150],
    [455, 150, 505, 105],
  ]);
  chart.click(457, 152);
  expect(pointsOf(chart)).toEqual(SET);
  expect(chart.api.now).toMatchObject({ tool: null, points: 0 });
  chart.api.undo();
  expect(chart.api.now.drawings).toEqual([]);
});

test('a mouse is exact: 8 px beside the last point is another one', () => {
  const chart = withSteps();
  chart.click(355, 150);
  chart.click(405, 75);
  chart.click(405, 83);
  expect(chart.api.now).toMatchObject({ tool: 'acme/steps', points: 3 });
});

test('it ends with its last possible point too', () => {
  const chart = withSteps();
  three(chart);
  chart.click(505, 75);
  expect(pointsOf(chart)).toEqual([...SET, [95, 55]]);
  expect(chart.api.now.tool).toBe(null);
});

test('`finish` ends it without the place of the pointer, and not before it has enough points', () => {
  const chart = withSteps();
  chart.api.finish();
  chart.click(355, 150);
  chart.api.finish();
  expect(chart.api.now).toMatchObject({ tool: 'acme/steps', points: 1 });
  chart.click(405, 75);
  chart.over(500, 100);
  chart.api.finish();
  expect(pointsOf(chart)).toEqual(SET.slice(0, 2));
  expect([chart.api.now.tool, chart.isTaken]).toEqual([null, false]);
  chart.api.finish();
  chart.pick('trend-line');
  chart.click(355, 150);
  chart.api.finish();
  expect(chart.api.now).toMatchObject({ tool: 'trend-line', points: 1 });
});

test('a finger ends it on the mark of the last point, which is 24 px wide', () => {
  const chart = withSteps();
  chart.click(355, 150, true);
  // Of a point that cannot be the last one it is as with a mouse.
  chart.click(355, 142, true);
  expect(chart.api.now.points).toBe(2);
  chart.click(355, 129, true);
  expect(chart.api.now.points).toBe(3);
  chart.click(355, 118, true);
  expect(chart.api.now).toMatchObject({ tool: null, points: 0 });
  expect(chart.api.now.drawings[0]!.drawing.points).toHaveLength(3);
});

test('a finger is on the mark where it touches, and not where its bar is', () => {
  const chart = withSteps();
  chart.click(355, 150, true);
  chart.click(405, 75, true);
  // 14 px beside the mark, on the bar that is 10 px beside it.
  chart.click(419, 75, true);
  expect(chart.api.now.points).toBe(3);
  chart.api.undo();
  // 11 px from the mark, and what it would set is 13 px away.
  chart.click(411, 84, true);
  expect(chart.api.now).toMatchObject({ tool: null, points: 0 });
  expect(pointsOf(chart)).toEqual(SET.slice(0, 2));
});

test('with the keys: a second Enter at the same place ends it, and a screen reader hears no "of 4"', () => {
  const chart = withSteps();
  const heard = () => {
    vi.advanceTimersByTime(100);
    return chart.note('drawings-spoken');
  };
  chart.key('ArrowUp');
  chart.key('Enter');
  expect(heard()).toMatch(/^Point 1: Dec 25, 2026, .*, \$50\.07$/);
  chart.key('Enter');
  chart.key('ArrowUp', { shiftKey: true });
  chart.key('Enter');
  expect(heard()).toMatch(/^Point 2: .*\$50\.77$/);
  chart.key('Enter');
  expect(heard()).toBe('Steps added, $50.07 to $50.77');
  expect(chart.api.now.drawings[0]!.drawing.points).toHaveLength(2);
});

test('the undo takes back its last point, and Escape all of it', () => {
  const chart = withSteps();
  three(chart);
  chart.api.undo();
  expect(chart.api.now).toMatchObject({ tool: 'acme/steps', points: 2 });
  chart.cancel('escape');
  expect(chart.api.now).toMatchObject({ tool: null, points: 0, drawings: [] });
});

test('each of its points can be dragged, and it is moved as a whole', () => {
  const chart = withSteps();
  three(chart);
  chart.api.finish();
  chart.paint();
  chart.pull([455, 150], [475, 135]);
  expect(pointsOf(chart)).toEqual([
    [80, 50],
    [85, 55],
    [92, 51],
  ]);
  chart.pull([380, 112], [390, 112]);
  expect(pointsOf(chart)).toEqual([
    [81, 50],
    [86, 55],
    [93, 51],
  ]);
});

test('from code it takes 2 to 4 points, and one with 5 that is stored is kept and not shown', () => {
  const chart = withSteps();
  const add = (count: number) =>
    chart.api.add({ tool: 'acme/steps', points: Array.from({ length: count }, (_, i) => at(80 + i, 50)) as never });
  for (const count of [1, 5]) {
    expect(() => add(count)).toThrow('"acme/steps" needs 2 to 4 points, each with a time, a price and an interval');
  }
  const { key } = add(4);
  chart.api.change(key, { points: [at(80, 50), at(81, 51)] });
  expect(pointsOf(chart)).toHaveLength(2);
  add(4);
  const { saved } = chart;
  const other = new DrawingChart({ available: [{ ...steps, maxPoints: 3 }] });
  other.host.kept.replace(saved)();
  other.paint();
  expect(other.api.now.drawings).toHaveLength(1);
  expect(other.saved).toEqual(saved);
});

test('a page that replaces it by one with another limit ends it', () => {
  const chart = withSteps();
  chart.click(355, 150);
  chart.api.update({ available: [{ ...steps, name: 'Other' }] });
  expect(chart.api.now.points).toBe(1);
  chart.api.update({ available: [{ ...steps, maxPoints: 3 }] });
  expect(chart.api.now).toMatchObject({ tool: null, points: 0 });
});

test.each([1, 2.5, NaN])('a limit of %d for a tool with two points is wrong', (maxPoints) => {
  expect(() => new DrawingChart({ available: [{ ...steps, maxPoints: maxPoints as never }] })).toThrow(
    'drawings: "maxPoints" of "acme/steps" has to be a whole number that is not below "points"',
  );
});
