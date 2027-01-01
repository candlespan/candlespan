import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DURATION, measure } from '../../perf/measure.ts';

// A page with 50 frames a second, on which nothing takes time but what a test says.
let clock = 0;
let frames: ((time: number) => void)[] = [];

beforeEach(() => {
  clock = 0;
  frames = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => {
    if (frames.push(run) > 1) {
      return;
    }
    setImmediate(() => {
      clock = Math.floor(clock / 20 + 1) * 20;
      const time = clock;
      frames.splice(0).forEach((each) => each(time));
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A chart whose frames take so many milliseconds. */
function drawing(cost: number) {
  const picture = { draw: () => void (clock += cost), drawNow() {}, layout: null };
  return { picture, request: () => requestAnimationFrame(() => picture.draw()) };
}

test('counts the step together with the frame that shows it', async () => {
  const chart = drawing(3);
  const times: number[] = [];
  const result = await measure([chart], (time) => {
    times.push(time);
    clock += 2;
    chart.request();
  });
  expect(times.slice(0, 2)).toEqual([0, 20]);
  expect(result).toEqual({ fps: 50, drawsPerChartPerSecond: 50, jsP95: 5, measured: 200 });
});

test('the frame of several charts is one frame, and one without a drawing does not count', async () => {
  const charts = [drawing(3), drawing(4)];
  const result = await measure(charts, (time) => {
    if (time % 100 === 0) {
      charts.forEach((chart) => chart.request());
    }
  });
  expect(result).toEqual({ fps: 50, drawsPerChartPerSecond: 10, jsP95: 7, measured: 40 });
});

test('gives the 95th percentile and not the worst', async () => {
  const chart = drawing(1);
  const steps = DURATION / 20;
  let step = 0;
  const result = await measure([chart], () => {
    step++;
    clock += step < steps * 0.04 ? 15 : step < steps * 0.1 ? 9 : 0;
    chart.request();
  });
  expect(result.jsP95).toBe(10);
});

test('gives no number when nothing was drawn', async () => {
  await expect(measure([drawing(1)], () => {})).rejects.toThrow('nothing was drawn');
});
