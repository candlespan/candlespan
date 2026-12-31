import type { Internals } from './setup.ts';

export const DURATION = 4000;

const round = (value: number) => Math.round(value * 10) / 10;
const p95 = (times: number[]) => round([...times].sort((a, b) => a - b)[Math.floor(times.length * 0.95)] ?? NaN);

const frame = () => new Promise<number>(requestAnimationFrame);

export async function until(done: () => boolean): Promise<void> {
  while (!done()) {
    await frame();
  }
}

/**
 * Runs `step` once a frame for DURATION and returns the frame rate and the time spent in JS per frame. `measured` says
 * from how many frames that time is: one in which nothing was drawn does not count.
 */
export async function measure(charts: readonly Pick<Internals, 'picture'>[], step: (time: number) => void) {
  let spent = 0;
  let draws = 0;
  for (const { picture } of charts) {
    const draw = picture.draw.bind(picture);
    picture.draw = () => {
      const before = performance.now();
      draw();
      spent += performance.now() - before;
      draws++;
    };
  }
  const times: number[] = [];
  const start = await frame();
  spent = draws = 0;
  let frames = 0;
  let now = start;
  while (now - start < DURATION) {
    const before = performance.now();
    step(now - start);
    const stepped = performance.now() - before;
    // The draws requested by the step run in the next frame, before this promise resolves.
    now = await frame();
    frames++;
    if (spent) {
      times.push(stepped + spent);
    }
    spent = 0;
  }
  if (!times.length) {
    throw new Error('nothing was drawn');
  }
  const seconds = (now - start) / 1000;
  return {
    fps: round(frames / seconds),
    drawsPerChartPerSecond: round(draws / charts.length / seconds),
    jsP95: p95(times),
    measured: times.length,
  };
}
