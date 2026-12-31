import { expect, test } from 'vitest';
import { matchBars } from '../../../src/time/match.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { randomSource } from '../../helpers/markets.ts';

const MINUTE = 60_000;
const START = Date.UTC(2026, 2, 2);

/** A market that opens at its own minute, is closed for some hours or days, and lacks bars without a trade. */
function market(random: () => number, step: number): Bar[] {
  // Days have the same stamp everywhere.
  const offset = step < 1440 ? Math.floor(random() * 4) * 15 : 0;
  const bars: Bar[] = [];
  let closedUntil = 0;
  for (let i = 0, count = 5 + random() * 60; i < count; i++) {
    if (random() < 0.05) {
      closedUntil = i + random() * 12;
    }
    if (i >= closedUntil && random() > 0.15) {
      bars.push(bar(START + (i * step + offset) * MINUTE));
    }
  }
  return bars;
}

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The rules once more, by walking over all other bars. Days are compared as texts. */
function walk(bars: readonly Bar[], other: readonly Bar[], step: number, now: number, i: number) {
  const { time } = bars[i]!;
  const isDay = step === 1440;
  const opensNoLater = (each: Bar) => (isDay ? day(each.time) <= day(time) : each.time <= time);
  const isOver = (each: Bar, moment: number) =>
    isDay ? day(each.time) < day(moment) : each.time + step * MINUTE <= moment;
  const last = other.at(-1);
  if (!last) {
    return null;
  }
  if (isOver(last, time)) {
    return { index: other.length - 1, past: true, later: false, ended: true };
  }
  if (i === bars.length - 1 && !isOver(bars[i]!, now)) {
    return { index: other.length - 1, past: false, later: isOver(bars[i]!, last.time), ended: false };
  }
  let found = null;
  for (const [index, each] of other.entries()) {
    if (opensNoLater(each)) {
      found = { index, past: isOver(each, time), later: false, ended: false };
    }
  }
  return found;
}

test('the same as a walk over all other bars, and no price is from a bar that opened later', () => {
  const steps = [
    ['5m', 5],
    ['1h', 60],
    ['1D', 1440],
  ] as const;
  let compared = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const random = randomSource(seed);
    const [interval, step] = steps[seed % 3]!;
    const [bars, other] = [market(random, step), market(random, step)];
    if (!bars.length) {
      continue;
    }
    const now = bars.at(-1)!.time + random() * 3 * step * MINUTE;
    const match = matchBars(bars, other, { interval, timezone: 'UTC' }, now);
    for (const i of bars.keys()) {
      const source = match.at(i);
      expect(source, `seed ${seed}, bar ${i}`).toEqual(walk(bars, other, step, now, i));
      if (source && !(match.open && i === bars.length - 1)) {
        expect(other[source.index]!.time).toBeLessThanOrEqual(bars[i]!.time);
      }
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(4000);
});
