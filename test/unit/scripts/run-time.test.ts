import { expect, test } from 'vitest';
import type { Clock } from '../../../src/clock.ts';
import { countTime } from '../../../src/scripts/run-time.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

/** Milliseconds until 1000 of them have counted. `late`: how much later than asked for each timer comes. */
function timeOf(isVisible: (now: number) => boolean, late = 0): number {
  const clock = new FakeClock();
  const slow: Clock = { now: () => clock.now(), after: (time, run) => clock.after(time + late, run) };
  let ended = NaN;
  countTime(
    slow,
    () => isVisible(clock.now()),
    1000,
    () => (ended = clock.now()),
  );
  clock.advance(3_600_000);
  expect(clock.waiting).toBe(0);
  return ended;
}

test.each<[name: string, isVisible: (now: number) => boolean, late: number, time: number]>([
  ['1000 ms in a page that is seen', () => true, 0, 1000],
  ['hidden from the start: 10 s', () => false, 0, 10_000],
  ['hidden after 500 ms: 500 + 5000', (now) => now <= 500, 0, 5500],
  ['hidden, each timer 900 ms late: 10 s', () => false, 900, 10_000],
  ['hidden, each timer comes once a minute: after 4 minutes', () => false, 59_900, 240_000],
])('%s', (_, isVisible, late, time) => {
  // A tenth is no exact number, so it can take one millisecond more.
  expect(Math.abs(timeOf(isVisible, late) - time)).toBeLessThanOrEqual(1);
});

test('one look that comes 3 hours late counts 250 ms', () => {
  let time = 0;
  let look = () => {};
  let isOver = false;
  countTime(
    { now: () => time, after: (_, run) => ((look = run), () => {}) },
    () => true,
    1000,
    () => (isOver = true),
  );
  const looks = [10_800_000, 250, 250, 249].map((passed) => {
    time += passed;
    look();
    return isOver;
  });
  expect(looks).toEqual([false, false, false, false]);
  time++;
  look();
  expect(isOver).toBe(true);
});

test('ended: never, and no timer is left', () => {
  const clock = new FakeClock();
  let isOver = false;
  const end = countTime(
    clock,
    () => true,
    1000,
    () => (isOver = true),
  );
  clock.advance(950);
  end();
  expect(clock.waiting).toBe(0);
  clock.advance(5000);
  expect(isOver).toBe(false);
});
