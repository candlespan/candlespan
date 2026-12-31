// A line by hand: one drag, points between bars, and no steps in its prices.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { drawnOn, penAt, simpler } from '../../../src/drawings/chart/freehand.ts';
import { pointBetween, shifted, standsAt } from '../../../src/drawings/chart/points.ts';
import { goToDrawing } from '../../../src/drawings/go-to.ts';
import { brush, defineDrawing, trendLine, type DrawingPoint } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { sceneOf, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const HOUR = 3_600_000;
const chartWith = (options = {}) => {
  const chart = new DrawingChart({ available: [brush, trendLine], ...options });
  chart.pick('brush');
  return chart;
};
const drawingOf = (chart: DrawingChart) => chart.api.now.drawings[0]!.drawing;
const CORNERS: [number, number][] = [
  [362, 100],
  [398, 171],
  [441, 90],
];
/** From 350, 150 through all corners. */
const drawn = (options = {}) => {
  const chart = chartWith(options);
  chart.pull([350, 150], ...CORNERS);
  return chart;
};
/** The places of a painted line, without the marks at its ends. */
const placesOf = (chart: DrawingChart) => {
  const ways = chart.lines.map(({ points }) => points).filter(([x0, y0, x1, y1]) => x0 !== x1 || y0 !== y1);
  return [...ways.map(([x, y]) => [x, y]), ways.at(-1)!.slice(2)] as [number, number][];
};
const expectAt = (found: readonly (readonly number[])[], wanted: readonly (readonly number[])[]) => {
  expect(found).toHaveLength(wanted.length);
  found.forEach(([x, y], i) => {
    // A part of a bar has three decimals: a hundredth of a pixel here.
    expect(Math.hypot(x! - wanted[i]![0]!, y! - wanted[i]![1]!)).toBeLessThan(0.02);
  });
};

test('one drag is one line, between bars and between ticks, where the pointer was', () => {
  const chart = drawn();
  expect(chart.api.now).toMatchObject({ tool: null, points: 0, selected: drawingOf(chart).key });
  expectAt(placesOf(chart), [[350, 150], ...CORNERS]);
  const { points } = drawingOf(chart);
  // Bar 79 stands at 345, and 100 px are 6.6667 in price.
  expect(points[0]).toEqual({ time: TIMES[79], price: 50, interval: '1h', part: 0.5 });
  expect(points[2]!.price).toBe(48.6);
  expect(points[1]!.price).toBeCloseTo(53.3333333, 5);
  chart.api.undo();
  expect(chart.api.now.drawings).toEqual([]);
});

test('it is seen while it is drawn, and no point counts before the end', () => {
  const chart = chartWith();
  chart.press(350, 150);
  chart.drag(...CORNERS);
  expectAt(placesOf(chart), [[350, 150], ...CORNERS]);
  expect(chart.api.now).toMatchObject({ tool: 'brush', points: 0, drawings: [] });
  chart.cancel('escape');
  // As with a line: the first one drops what is held, and the tool stays on.
  expect(chart.api.now).toMatchObject({ tool: 'brush', drawings: [] });
  expect(chart.lines).toEqual([]);
  chart.release(441, 90);
  expect(chart.api.now.drawings).toEqual([]);
  chart.cancel('escape');
  expect(chart.api.now.tool).toBe(null);
});

test('a press without a way draws nothing, and the tool stays on', () => {
  const chart = chartWith();
  for (const touch of [false, true]) {
    chart.click(350, 150, touch);
    expect(chart.api.now).toMatchObject({ tool: 'brush', points: 0 });
  }
  chart.pull([350, 150], [351, 150]);
  expect(chart.api.now).toMatchObject({ tool: 'brush', points: 0, drawings: [] });
  chart.pull([350, 150], ...CORNERS);
  expect(chart.api.now.drawings).toHaveLength(1);
});

test('a finger draws where it touches, and a second one drops it', () => {
  const chart = chartWith();
  chart.press(350, 150, true);
  expect(chart.drag(...CORNERS)).toBe(false);
  chart.cancel('pointer');
  expect(chart.api.now).toMatchObject({ tool: 'brush', drawings: [] });
  chart.press(350, 150, true);
  chart.drag(...CORNERS);
  chart.release(441, 90);
  expectAt(placesOf(chart), [[350, 150], ...CORNERS]);
});

test('with the keys it is drawn like a path', () => {
  const chart = chartWith();
  chart.key('ArrowLeft');
  chart.key('Enter');
  chart.key('ArrowLeft', { shiftKey: true });
  chart.key('Enter');
  chart.key('Enter');
  expect(chart.api.now.tool).toBe(null);
  expect(drawingOf(chart).points.map(({ time, part }) => [TIMES.indexOf(time), part])).toEqual([
    [98, undefined],
    [88, undefined],
  ]);
});

test('neither the magnet nor Shift holds it', () => {
  const chart = chartWith({ magnet: true });
  chart.press(350, 147);
  chart.drag([390, 153, { shift: true, ctrl: false, alt: false }], [430, 147]);
  chart.release(430, 147);
  // All prices of the bars are 50, at 150.
  expectAt(placesOf(chart), [
    [350, 147],
    [390, 153],
    [430, 147],
  ]);
});

test('it moves as a whole, without steps, and its ends are marked but cannot be taken', () => {
  const chart = drawn();
  const before = placesOf(chart);
  const marks = () => chart.lines.filter(({ points: [x0, y0, x1, y1] }) => x0 === x1 && y0 === y1);
  expect(marks().map(({ width }) => width)).toEqual([7, 7]);
  expectAt(
    marks().map(({ points }) => points.slice(0, 2)),
    [before[0]!, before.at(-1)!],
  );
  // At its end, by 3 bars and 0.4 px, where a tick is 0.15 px.
  chart.pull([441, 90], [471, 90.7]);
  const moved = placesOf(chart);
  expectAt(
    moved,
    before.map(([x, y]) => [x + 30, y + 0.7]),
  );
  chart.key('ArrowRight');
  chart.key('ArrowUp');
  const [, step] = [placesOf(chart), placesOf(chart)[0]![1] - moved[0]![1]];
  expect(step).toBeCloseTo(-1.05, 1);
  expectAt(
    placesOf(chart),
    moved.map(([x, y]) => [x + 10, y + step]),
  );
  const copy = chart.api.copy(drawingOf(chart));
  expect(copy.points.map(({ part }) => part)).toEqual(drawingOf(chart).points.map(({ part }) => part));
  chart.api.select(null);
  chart.paint();
  expect(marks()).toEqual([]);
});

test('a long line is stored with at most 200 points, and looks the same', () => {
  const chart = chartWith();
  const wave = Array.from({ length: 1500 }, (_, i): [number, number] => [
    20 + (i % 500) + 10 * Math.sin(i / 9),
    150 + 90 * Math.sin(i / 25) + 20 * Math.floor(i / 500),
  ]);
  chart.press(...wave[0]!);
  chart.drag(...wave.slice(1));
  chart.release(...wave.at(-1)!);
  const { points } = drawingOf(chart);
  expect(points.length).toBeGreaterThan(100);
  expect(points.length).toBeLessThanOrEqual(200);
  expect(JSON.stringify(points).length).toBeLessThan(15_000);
});

test('points that change nothing in the look are left out, and corners stay', () => {
  const scene = sceneOf();
  const at = (x: number, y: number) => penAt({ x, y }, scene)!;
  const straight = Array.from({ length: 50 }, (_, i) => at(100 + 4 * i, 200 - i));
  expect(simpler(straight, 200, scene)).toEqual([straight[0], straight[49]]);
  const corner = [at(100, 200), at(150, 200.4), at(200, 200), at(200, 100), at(100, 200)];
  expect(simpler(corner, 200, scene)).toEqual([corner[0], corner[2], corner[3], corner[4]]);
  expect(simpler(corner, 3, scene).length).toBeLessThanOrEqual(3);
});

test('a pen that goes on for long is made simpler on its way, and one that rests adds nothing', () => {
  const scene = sceneOf();
  let points: readonly DrawingPoint[] = [];
  let most = 0;
  for (let i = 0; i < 2500; i++) {
    points = drawnOn(points, { x: 300 + 200 * Math.sin(i / 7), y: 150 + 100 * Math.cos(i / 11) }, scene);
    most = Math.max(most, points.length);
  }
  expect(most).toBe(1000);
  expect(drawnOn(points, { x: 300 + 200 * Math.sin(2499 / 7) + 1, y: 150 + 100 * Math.cos(2499 / 11) }, scene)).toBe(
    points,
  );
});

test('it begins where the pen goes down, not where the keys have been', () => {
  const chart = chartWith();
  chart.key('ArrowLeft');
  chart.key('Enter');
  expect(chart.cross).toBeTruthy();
  chart.press(350, 150);
  chart.drag(...CORNERS);
  expect(chart.cross).toBeUndefined();
  chart.release(441, 90);
  expectAt(placesOf(chart), [[350, 150], ...CORNERS]);
});

test('the pen stays in the pane, and at the first bar', () => {
  const scene = sceneOf({ times: TIMES.slice(0, 20) });
  // Bar 0 stands at 355 there.
  expect(penAt({ x: 200, y: 150 }, scene)).toEqual({ time: TIMES[0], price: 50, interval: '1h' });
  expect(penAt({ x: 9000, y: -50 }, scene)).toMatchObject({ price: 60 });
});

test('a part is never the whole way', () => {
  const { places, series } = sceneOf();
  expect(pointBetween(10.9999, 50, places, series)).toMatchObject({ time: TIMES[10], part: 0.999 });
  expect(pointBetween(10.0001, 50, places, series)).toEqual({ time: TIMES[10], price: 50, interval: '1h' });
});

test('on a shorter interval it stands on the way to the next period, on a longer one at its bar', () => {
  const point: DrawingPoint = { time: TIMES[24]!, price: 50, interval: '1h', part: 0.5 };
  const quarters = sceneOf({
    interval: '15m',
    times: Array.from({ length: 200 }, (_, i) => TIMES[0]! + (i * HOUR) / 4),
  });
  expect(standsAt(point, quarters.places, quarters.series)?.index).toBe(98);
  const days = sceneOf({ interval: '1D', times: [0, 1, 2].map((day) => TIMES[0]! + 24 * day * HOUR) });
  // Also in the last hour of a day.
  expect(standsAt({ ...point, time: TIMES[47]! }, days.places, days.series)?.index).toBe(1);
  // A day on hours.
  const { places, series } = sceneOf();
  expect(standsAt({ ...point, interval: '1D' }, places, series)?.index).toBe(36);
});

test('over a weekend it goes to the last bar before it', () => {
  // Monday to Friday, 9 to 16 o'clock, for two weeks.
  const times = Array.from({ length: 14 }, (_, day) => day)
    .filter((day) => day % 7 < 5)
    .flatMap((day) => Array.from({ length: 8 }, (_, hour) => TIMES[0]! + (24 * day + 9 + hour) * HOUR));
  const { places, series } = sceneOf({ times });
  const friday = { time: TIMES[0]! + 96 * HOUR, price: 50, interval: '1D' } as const;
  const placeAt = (part: number) => standsAt({ ...friday, part }, places, series)!.index;
  expect([0, 0.5, 0.999].map(placeAt)).toEqual([32, 35.5, 38.993]);
  // On its own interval the next bar is that of Monday.
  const last = { time: times[39]!, price: 50, interval: '1h', part: 0.5 } as const;
  expect(standsAt(last, places, series)!.index).toBe(39.5);
});

test('a move on a shorter interval keeps the look, one on a longer interval keeps the part', () => {
  const day: DrawingPoint = { time: TIMES[24]!, price: 50, interval: '1D', part: 0.25 };
  const { places, series } = sceneOf();
  const hour = shifted(day, 3, 51, places, series)!;
  expect(hour).toEqual({ time: TIMES[33], price: 51, interval: '1h' });
  expect(standsAt(hour, places, series)!.index).toBe(standsAt(day, places, series)!.index + 3);
  const days = sceneOf({ interval: '1D', times: [0, 1, 2, 3].map((day) => TIMES[0]! + 24 * day * HOUR) });
  const point: DrawingPoint = { time: TIMES[30]!, price: 50, interval: '1h', part: 0.4 };
  expect(shifted(point, 1, 50, days.places, days.series)).toEqual({ ...point, time: TIMES[54] });
});

test('`part` comes in and out of `add` and `change`, and one that is wrong does not', () => {
  const chart = new DrawingChart({ available: [brush, trendLine] });
  const points = [
    { time: TIMES[80]!, price: 50, part: 0.25 },
    { time: TIMES[81]!, price: 51 },
  ] as const;
  const added = chart.api.add({ tool: 'brush', points });
  expect(added.points).toEqual([
    { time: TIMES[80], price: 50, interval: '1h', part: 0.25 },
    { time: TIMES[81], price: 51, interval: '1h' },
  ]);
  chart.api.change(added, { points: [points[1], { ...points[0], part: 0 }] });
  expect(drawingOf(chart).points[1]).toMatchObject({ part: 0 });
  for (const part of [1, -0.1, NaN, '0.5' as never]) {
    expect(() => chart.api.add({ tool: 'brush', points: [points[1], { ...points[0], part }] })).toThrow(RangeError);
  }
});

test('a point that is dragged to another bar is at that bar', () => {
  const chart = new DrawingChart({ available: [trendLine] });
  const [time, end] = [TIMES[80]!, TIMES[90]!];
  const { key } = chart.api.add({
    tool: 'trend-line',
    points: [
      { time, price: 50, part: 0.5 },
      { time: end, price: 50, part: 0.5 },
    ],
  });
  chart.api.select(key);
  chart.paint();
  chart.pull([360, 150], [400, 150]);
  expect(drawingOf(chart).points.map(({ part }) => part)).toEqual([undefined, 0.5]);
});

test('a freehand tool needs the most that it can have, and that is a line', () => {
  const base = { id: 'acme/pen', name: 'Pen', freehand: true, inputs: {}, shapes: () => [] };
  for (const pen of [defineDrawing({ ...base, points: 2 }), defineDrawing({ ...base, points: 1, maxPoints: 1 })]) {
    expect(() => new DrawingChart({ available: [pen] })).toThrow(
      'drawings: "acme/pen" is drawn freehand and needs "maxPoints", at least 2',
    );
  }
});

test('a high price in a small range has no steps', () => {
  const { frame, ...rest } = sceneOf();
  // 300 px are 0.2 in price.
  const scene = { ...rest, frame: { ...frame, value: (y: number) => 100_000.2 - y / 1500 } };
  const prices = [145, 146, 147].map((y) => penAt({ x: 300, y }, scene)!.price);
  expect(prices.map((price) => Math.round((100_000.2 - price) * 1500))).toEqual([145, 146, 147]);
});

test('an undo while the pen is down takes its line back, and not the drawing before it', () => {
  const chart = drawn();
  const { key } = drawingOf(chart);
  chart.pick('brush');
  chart.press(200, 100);
  chart.drag([240, 130]);
  chart.api.undo();
  expect(chart.api.now).toMatchObject({ tool: 'brush', drawings: [{ drawing: { key } }] });
  chart.drag([260, 160], [280, 100]);
  chart.release(280, 100);
  expect(chart.api.now.drawings).toHaveLength(1);
  // The next one is drawn again.
  chart.pull([200, 100], [240, 130]);
  expect(chart.api.now.drawings).toHaveLength(2);
});

test('the keys do nothing while the pen is down', () => {
  const chart = chartWith();
  chart.press(350, 150);
  chart.drag([362, 100]);
  chart.key('ArrowLeft');
  chart.key('Enter');
  expect(chart.cross).toBeUndefined();
  chart.drag([398, 171], [441, 90]);
  chart.release(441, 90);
  expectAt(placesOf(chart), [[350, 150], ...CORNERS]);
});

test('no mark of the magnet stands beside the pen', () => {
  const chart = chartWith({ magnet: true });
  chart.over(350, 147);
  expect(chart.lines).toEqual([]);
  // The keys begin there, and what they aim at is marked.
  chart.key('ArrowLeft');
  expect(chart.lines).not.toEqual([]);
});

test('"Go to" shows the bars that it stands between', async () => {
  const { places, series, frame } = sceneOf();
  const day = { time: TIMES[24]!, price: 50, interval: '1D' } as const;
  const drawing = {
    key: 'a',
    tool: 'brush',
    inputs: {},
    points: [
      { ...day, part: 0.76 },
      { ...day, part: 0.875 },
    ],
  };
  const show = vi.fn(async (_: unknown, _to: object) => true);
  const drawings = { find: () => drawing, toolOf: () => brush, scene: { places, series, frame } };
  await goToDrawing({ show } as never, drawings as never, 'a');
  expect(show.mock.calls[0]![1]).toMatchObject({ from: TIMES[24 + 18], to: TIMES[24 + 21] });
});

test('on a shorter interval it moves left as far as it has bars', () => {
  const { places, series } = sceneOf();
  const day: DrawingPoint = { time: TIMES[0]!, price: 50, interval: '1D', part: 0.75 };
  expect(shifted(day, -18, 50, places, series)).toEqual({ time: TIMES[0], price: 50, interval: '1h' });
  expect(shifted(day, -19, 50, places, series)).toBe(null);
});

test('a move by whole bars keeps the part as it is', () => {
  const { places, series } = sceneOf();
  const point: DrawingPoint = { time: TIMES[5]!, price: 50, interval: '1h', part: 0.0004 };
  expect(shifted(point, 2, 51, places, series)).toEqual({ ...point, time: TIMES[7], price: 51 });
  expect(shifted(point, -6, 50, places, series)).toBe(null);
});

test('it never goes back between two periods, also where nobody has traded at the start of one', () => {
  const quarter = HOUR / 4;
  // Nothing at 1:00.
  const times = [0, 1, 2, 3, 5, 6, 7, 8].map((i) => TIMES[0]! + i * quarter);
  const { places, series } = sceneOf({ interval: '15m', times });
  const found = [0, 1].flatMap((hour) =>
    [0, 0.5, 0.999].map(
      (part) => standsAt({ time: TIMES[hour]!, price: 50, interval: '1h', part }, places, series)!.index,
    ),
  );
  expect(found).toEqual([...found].sort((a, b) => a - b));
});
