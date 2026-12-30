// What a tool can say of its points: whose time one takes, how they are called, and that its lines have no end.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defineDrawing, trendLine, type AnyTool } from '../../../src/drawings.ts';
import { language } from '../../../src/i18n.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const color = '#8b5cf6';
/** The third point stands at the time of the second one. */
const box = defineDrawing({
  id: 'acme/box',
  name: 'Box',
  points: 3,
  time: 'ends',
  timeFrom: { 2: 1 },
  pointNames: ['Entry', 'Target', 'Stop'],
  handles: [
    [0, 0],
    [1, 1],
    [1, 2],
  ],
  inputs: {},
  shapes: ({ points: [a, b, c] }) => [
    { line: [a, b], color },
    { line: [a, c], color },
  ],
});
const at = (bar: number, price: number) => ({ time: TIMES[bar]!, price, interval: '1h' }) as const;
const pointsOf = (chart: DrawingChart) =>
  chart.api.now.drawings[0]!.drawing.points.map(({ time, price }) => [TIMES.indexOf(time), price]);
const chartWith = (...available: AnyTool[]) => new DrawingChart({ available });
const heard = (chart: DrawingChart, ms: number) => {
  vi.advanceTimersByTime(ms);
  return chart.note('drawings-spoken');
};

test('a point takes the time of another one when it is added and when it is changed', () => {
  const chart = chartWith(box);
  const { key } = chart.api.add({ tool: 'acme/box', points: [at(80, 50), at(90, 55), at(3, 48)] });
  expect(pointsOf(chart)).toEqual([
    [80, 50],
    [90, 55],
    [90, 48],
  ]);
  chart.api.change(key, { points: [at(80, 50), { ...at(95, 55), interval: '30m' }, at(80, 47)] });
  expect(chart.api.now.drawings[0]!.drawing.points[2]).toEqual({ ...at(95, 47), interval: '30m' });
});

test('by hand it stands there while it is drawn, and the handle at it moves the time of both', () => {
  const chart = chartWith(box);
  chart.pick('acme/box');
  chart.click(355, 150);
  chart.click(455, 75);
  chart.over(400, 180);
  // The line to the third point ends at the bar of the second one.
  expect(chart.lines[1]!.points).toEqual([355, 150, 455, 180]);
  chart.click(400, 180);
  expect(pointsOf(chart)).toEqual([
    [80, 50],
    [90, 55],
    [90, 48],
  ]);
  chart.pull([455, 180], [475, 195]);
  expect(pointsOf(chart)).toEqual([
    [80, 50],
    [92, 55],
    [92, 47],
  ]);
  chart.api.undo();
  chart.api.undo();
  expect(chart.api.now.drawings).toEqual([]);
});

test('its title and what is said of it end with the last point that has a time of its own', () => {
  const chart = chartWith(box);
  chart.pick('acme/box');
  chart.key('ArrowUp');
  chart.key('Enter');
  expect(heard(chart, 100)).toMatch(/^Entry: Dec 25, 2026, .*, \$50\.07$/);
  chart.key('ArrowUp', { shiftKey: true });
  chart.key('Enter');
  expect(heard(chart, 100)).toMatch(/^Target: .*\$50\.77$/);
  chart.key('ArrowDown', { shiftKey: true });
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Box added, $50.07 to $50.77');
  chart.key('ArrowUp');
  expect(heard(chart, 500)).toBe('Box, $50.14 to $50.84');
});

test('the name of the next point stands above the prices until the last one, in the language of now', () => {
  const chart = chartWith(box, trendLine);
  chart.pick('acme/box');
  expect(chart.said).toBe('Next: Entry');
  chart.click(355, 150);
  expect(chart.said).toBe('Next: Target');
  chart.api.undo();
  expect(chart.said).toBe('Next: Entry');
  chart.press(200, 250, true);
  chart.drag([150, 220]);
  chart.release(150, 220);
  expect(chart.said).toBe('Tap anywhere to set the point');
  chart.click(150, 220, true);
  expect(chart.said).toBe('Next: Target');
  const texts = { 'Next: {name}': 'Dalej: {name}', Target: 'Cel' };
  chart.host.set([...chart.modules, language({ locale: 'pl', texts })]);
  expect(chart.said).toBe('Dalej: Cel');
  chart.pick('trend-line');
  expect(chart.said).toBeUndefined();
  chart.pick('acme/box');
  chart.cancel('escape');
  expect(chart.said).toBeUndefined();
});

test('one without an end asks for older bars also when all of its points are before the first one', () => {
  const lines = { points: 2, inputs: {}, shapes: () => [] } as const;
  const early = [at(0, 50), at(1, 51)].map((point) => ({ ...point, time: point.time - 1e9 }));
  const historyOf = (tool: AnyTool) => {
    const chart = chartWith(tool);
    chart.api.add({ tool: tool.id, points: early } as never);
    chart.paint();
    return chart.history > 0;
  };
  expect(historyOf(defineDrawing({ id: 'a', name: 'A', ...lines }))).toBe(false);
  expect(historyOf(defineDrawing({ id: 'b', name: 'B', endless: true, ...lines }))).toBe(true);
});

test('a stored drawing with another number of points than its tool is kept as it is, and not shown', () => {
  const old = chartWith(trendLine);
  const { key } = old.api.add({ tool: 'trend-line', points: LINE });
  const other = defineDrawing({
    id: 'trend-line',
    name: 'Other',
    points: 3,
    timeFrom: { 1: 0 },
    inputs: {},
    shapes: () => [],
  });
  const chart = chartWith(other);
  chart.host.kept.replace(old.saved)();
  chart.paint();
  expect(chart.api.now.drawings).toEqual([]);
  chart.api.select(key);
  expect(chart.api.now.selected).toBe(null);
  // Its times are not those of the other tool.
  expect(() => chart.api.change(key, { locked: true })).toThrow('no tool "trend-line" for 2 points');
  chart.api.removeAll();
  expect(chart.saved).toEqual(old.saved);
  old.api.select(key);
  old.api.update({ available: [other] });
  expect(old.api.now.selected).toBe(null);
});

test('a point can only take the time of one that has its own', () => {
  const lines = { points: 3, inputs: {}, shapes: () => [] } as const;
  const wrong: readonly Record<number, number>[] = [{ 0: 0 }, { 1: 0, 2: 1 }, { 0: 1, 1: 0 }, { 2: 3 }, { 3: 0 }];
  for (const timeFrom of wrong) {
    expect(() => chartWith(defineDrawing({ id: 'a', name: 'A', timeFrom, ...lines }))).toThrow(
      'drawings: "timeFrom" of "a" has to take times from points that have their own',
    );
  }
  expect(() => chartWith(defineDrawing({ id: 'a', name: 'A', timeFrom: { 0: 2, 1: 2 }, ...lines }))).not.toThrow();
});

test('no older bars for a time that a point does not use', () => {
  const lines = { points: 3, inputs: {}, shapes: () => [] } as const;
  const chart = chartWith(defineDrawing({ id: 'a', name: 'A', ...lines }));
  chart.api.add({ tool: 'a', points: [at(80, 50), at(85, 51), { ...at(0, 52), time: TIMES[0]! - 1e9 }] } as never);
  chart.paint();
  expect(chart.history).toBeGreaterThan(0);
  // The same drawing, once the tool says that the third point has the time of the second one.
  chart.api.update({ available: [defineDrawing({ id: 'a', name: 'A', timeFrom: { 2: 1 }, ...lines })] });
  chart.paint();
  expect(chart.history).toBe(0);
});

test('a time that a point does not use keeps nobody from moving the drawing', async () => {
  const lines = {
    points: 3,
    inputs: {},
    shapes: ({ points: [a, b] }) => [{ line: [a!, b!], color }],
  } as const satisfies Partial<AnyTool>;
  const chart = chartWith(defineDrawing({ id: 'a', name: 'A', ...lines }));
  const { key } = chart.api.add({
    tool: 'a',
    points: [at(80, 50), at(90, 50), { ...at(0, 50), time: TIMES[0]! - 1e9 }],
  });
  chart.api.update({ available: [defineDrawing({ id: 'a', name: 'A', timeFrom: { 2: 1 }, ...lines })] });
  chart.api.select(key);
  chart.paint();
  chart.pull([400, 150], [420, 150]);
  expect(pointsOf(chart)).toEqual([
    [82, 50],
    [92, 50],
    [92, 50],
  ]);
  chart.api.undo();
  chart.api.select(key);
  chart.key('ArrowRight');
  expect(pointsOf(chart)[0]).toEqual([81, 50]);
});

test('a tool that the page replaces by one with other points ends, and one with as many goes on', () => {
  const lines = { inputs: {}, shapes: () => [] } as const;
  const chart = chartWith(defineDrawing({ id: 'a', name: 'A', points: 2, ...lines }));
  chart.pick('a');
  chart.click(355, 150);
  chart.api.update({ available: [defineDrawing({ id: 'a', name: 'B', points: 2, ...lines })] });
  expect(chart.api.now).toMatchObject({ tool: 'a', points: 1 });
  chart.api.update({ available: [defineDrawing({ id: 'a', name: 'C', points: 3, ...lines })] });
  expect(chart.api.now).toMatchObject({ tool: null, points: 0 });
  chart.click(455, 75);
  expect(chart.saved).toEqual({});
});

test('a text without a place cannot be pressed', () => {
  const lost = defineDrawing({
    id: 'a',
    name: 'A',
    points: 1,
    inputs: {},
    // As the level of an extension below 0 on a logarithm.
    shapes: ({ points: [[x]] }) => [{ text: 'A level', at: [x, NaN], color }],
  });
  const chart = chartWith(lost);
  chart.api.add({ tool: 'a', points: [at(80, 50)] });
  chart.paint();
  chart.click(360, 20);
  expect(chart.api.now.selected).toBe(null);
});
