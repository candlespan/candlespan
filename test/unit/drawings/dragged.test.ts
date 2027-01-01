import { expect, test } from 'vitest';
import { dragged, gripAt } from '../../../src/drawings/chart/dragged.ts';
import { pointAt, shifted, toTick } from '../../../src/drawings/chart/points.ts';
import type { Handle } from '../../../src/drawings/tools/define.ts';
import type { DrawingPoint } from '../../../src/drawings/types.ts';
import { at, frameOf, LINE, sceneOf, TIMES, type FrameOptions } from '../../helpers/drawings/frames.ts';

type Place = [x: number, y: number];

/** Grabs at `from` and moves to `to`. The frame of `after` is there from then on. */
function drag(
  handle: number | Handle | null,
  [x, y]: Place,
  to: Place,
  {
    shift = false,
    points = LINE as readonly DrawingPoint[],
    before = {},
    after = before,
  }: {
    shift?: boolean;
    points?: readonly DrawingPoint[];
    before?: FrameOptions;
    after?: FrameOptions;
  } = {},
) {
  const grip = gripAt(points, typeof handle === 'number' ? [handle, handle] : handle, { x, y }, sceneOf(before));
  return grip && dragged(points, grip, { x: to[0], y: to[1], shift, magnet: 0 }, sceneOf(after));
}

const seen = (points: readonly DrawingPoint[] | null) => points?.map(({ time, price }) => [TIMES.indexOf(time), price]);

test('the frame of these tests', () => {
  const frame = frameOf();
  expect([frame.x(89), frame.x(99), frame.y(47.3), frame.y(50.8)].map((value) => Number(value.toFixed(6)))).toEqual([
    445, 545, 190.5, 138,
  ]);
});

test('a handle that was grabbed 2 px off goes to where the pointer has taken it', () => {
  expect(drag(1, [547, 140], [587, 110])).toEqual([
    LINE[0],
    { time: at('2026-12-25T07:00'), price: 52.8, interval: '1h' },
  ]);
});

test('a pointer outside of the pane: the handle stays at its edge', () => {
  const end = (to: Place) => drag(1, [545, 138], to)![1]!;
  expect(end([700, 138]).time).toBe(at('2026-12-25T08:00'));
  expect(end([-50, 138]).time).toBe(TIMES[45]);
  expect([end([545, -30]).price, end([545, 400]).price]).toEqual([60, 40]);
});

test('a handle at its bar changes only the price, and keeps a time within that bar', () => {
  const points = [LINE[0], { time: TIMES[99]! + 35 * 60_000, price: 50.8, interval: '5m' as const }];
  expect(drag(1, [545, 138], [549, 123], { points })).toEqual([LINE[0], { ...points[1], price: 51.8 }]);
});

test('Shift keeps the line level', () => {
  expect(seen(drag(1, [545, 138], [555, 60], { shift: true }))![1]).toEqual([-1, 47.3]);
  expect(seen(drag(0, [445, 190.5], [435, 60], { shift: true }))![0]).toEqual([88, 50.8]);
});

test('of three points and more, Shift takes the price of the point before, as while drawing', () => {
  const points = [LINE[0], LINE[1], { ...LINE[1], time: TIMES[94]!, price: 45 }];
  // The points are at x 445, 545 and 495.
  const prices = (handle: number, x: number, y: number) =>
    drag(handle, [x, y], [x + 10, 60], { shift: true, points })!.map(({ price }) => price);
  expect(prices(0, 445, 190.5)).toEqual([50.8, 50.8, 45]);
  expect(prices(1, 545, 138)).toEqual([47.3, 47.3, 45]);
  expect(prices(2, 495, 225)).toEqual([47.3, 50.8, 50.8]);
});

test('the whole line, and only to the side: its prices keep their digits', () => {
  expect(seen(drag(null, [500, 160], [470, 145]))).toEqual([
    [86, 48.3],
    [96, 51.8],
  ]);
  const points = [{ ...LINE[0], price: 47.3051 }, LINE[1]];
  expect(seen(drag(null, [500, 160], [470, 160], { points }))).toEqual([
    [86, 47.3051],
    [96, 50.8],
  ]);
});

test('a whole line with its first point outside of the picture moves like any other', () => {
  const points = [{ ...LINE[0], time: TIMES[2]!, price: 90 }, LINE[1]];
  expect(seen(drag(null, [545, 138], [535, 123], { points }))).toEqual([
    [1, 91],
    [98, 51.8],
  ]);
});

test('on a logarithm the whole line stays under the hand', () => {
  const before = { logarithmic: true };
  const { frame } = sceneOf(before);
  const moved = drag(null, [500, 160], [500, 145], { before })!;
  moved.forEach(({ price }, i) => expect(frame.y(LINE[i]!.price) - frame.y(price)).toBeCloseTo(15, 0));
});

test('older bars arrive in the middle: the same result', () => {
  for (const handle of [0, 1, null]) {
    const from: Place = handle === 0 ? [445, 190.5] : [545, 138];
    expect(drag(handle, from, [520, 100], { after: { older: 40 } })).toEqual(drag(handle, from, [520, 100]));
  }
});

test('a line that would lose a point has no place there, and one without a place cannot be held', () => {
  const points = [{ ...LINE[0], time: TIMES[2]! }, LINE[1]];
  expect(drag(null, [545, 138], [505, 138], { points })).toBeNull();
  expect(drag(0, [445, 190.5], [400, 100], { points: [{ ...LINE[0], time: TIMES[0]! - 1 }, LINE[1]] })).toBeNull();
});

const move = (point: DrawingPoint, bars: number, options: FrameOptions) => {
  const { places, series } = sceneOf(options);
  return shifted(point, bars, point.price, places, series);
};
const days = (...texts: string[]) => texts.map((text) => at(`${text}T00:00`));

test('days bring 14:35 on Monday to 14:35 on Thursday, also when the clocks change', () => {
  const point = { time: at('2026-12-21T19:35'), price: 50, interval: '5m' as const };
  const week = {
    interval: '1D',
    timezone: 'America/New_York',
    times: days('2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'),
  } as const;
  expect(move(point, 3, week)).toEqual({ ...point, time: at('2026-12-24T19:35') });
  const spring = { ...week, times: days('2026-03-06', '2026-03-09') };
  expect(move({ ...point, time: at('2026-03-06T19:35') }, 1, spring)!.time).toBe(at('2026-03-09T18:35'));
});

test('a month is shorter, and a Thursday stays one on weeks', () => {
  const months = { interval: '1M', times: days('2026-01-02', '2026-02-02', '2026-03-02') } as const;
  expect(move({ time: at('2026-01-30T14:35'), price: 50, interval: '5m' }, 1, months)!.time).toBe(
    at('2026-02-28T14:35'),
  );
  const weeks = { interval: '1W', times: days('2026-12-14', '2026-12-21') } as const;
  expect(move({ time: at('2026-12-17T00:00'), price: 50, interval: '1D' }, 1, weeks)).toEqual({
    time: at('2026-12-24T00:00'),
    price: 50,
    interval: '1D',
  });
});

test('a week that begins on Sunday and lacks its first days: a Thursday stays in it', () => {
  // The second bar is a Wednesday, 16 December 2026.
  const weeks = {
    interval: '1W',
    timezone: 'Asia/Jerusalem',
    times: days('2026-12-06', '2026-12-16', '2026-12-20'),
    fromSunday: true,
  } as const;
  const moved = (day: string) => move({ time: at(`${day}T00:00`), price: 50, interval: '1D' }, 1, weeks)!.time;
  expect([moved('2026-12-07'), moved('2026-12-10')]).toEqual([at('2026-12-17T00:00'), at('2026-12-19T00:00')]);
});

test('hours keep the minutes within them, and a longer interval is set anew', () => {
  const five = { time: TIMES[10]! + 5 * 60_000, price: 50, interval: '5m' as const };
  expect(move(five, 3, {})).toEqual({ ...five, time: TIMES[13]! + 5 * 60_000 });
  expect(move({ time: at('2026-12-22T00:00'), price: 50, interval: '1D' }, 2, {})).toEqual({
    time: at('2026-12-22T02:00'),
    price: 50,
    interval: '1h',
  });
});

test('a point is set at a bar and a tick, and left of the first bar at that one', () => {
  const { places, series } = sceneOf();
  expect(pointAt(-3, 50, places, series)).toEqual({ time: TIMES[0], price: 50, interval: '1h' });
  expect(pointAt(3, NaN, places, series)).toBeNull();
  expect([toTick(47.305000001, 0.01), toTick(0.3, 0.1), toTick(47.3, 0.25), toTick(3e-8, 1e-8)]).toEqual([
    47.31, 0.3, 47.25, 3e-8,
  ]);
});

test('a corner of a box moves the time of one point and the price of the other', () => {
  // x of the first point and y of the second one, 2 px off.
  expect(seen(drag([0, 1], [447, 140], [467, 110]))).toEqual([
    [91, 47.3],
    [99, 52.8],
  ]);
  expect(seen(drag([1, 0], [545, 190.5], [535, 180.5], { shift: true }))).toEqual([
    [89, 47.97],
    [98, 50.8],
  ]);
});
