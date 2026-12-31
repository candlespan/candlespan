import { expect, test } from 'vitest';
import { carry, fitOf, type Answered } from '../../../src/indicators/carry.ts';
import type { Bar } from '../../../src/types.ts';
import { bar, generateBars } from '../../helpers/bars.ts';

/** At the times 0 to 4, with the closes 10 to 14. */
const run: readonly Bar[] = [0, 1, 2, 3, 4].map((time) => bar(time, 10 + time));
const values = [100, 101, 102, 103, 104];

const changed = (i: number, change: Partial<Bar>) => run.map((bar, at) => (at === i ? { ...bar, ...change } : bar));
const withOneMore = (time: number) => [...run, bar(time)].sort((a, b) => a.time - b.time);

/** What is drawn over `bars` after a run over `run`. */
function drawn(
  bars: readonly Bar[],
  { late = true, complete = true, ...changes }: Partial<Omit<Answered, 'values'>> & { late?: boolean } = {},
) {
  const answered = { bars: run, complete: true, warmup: 0, values: { value: Float64Array.from(values) }, ...changes };
  return [...carry(answered, fitOf(answered.bars, bars), { bars: bars.length, complete }, late).value!];
}

test('nothing has changed: every value', () => {
  expect(fitOf(run, run)).toEqual({ shift: 0, same: 5, newest: 4 });
  for (const late of [true, false]) {
    expect(drawn(run, { late })).toEqual(values);
  }
  // As after `reload()`.
  expect(
    drawn(
      run.map((bar) => ({ ...bar })),
      { late: false },
    ),
  ).toEqual(values);
});

test('each plot has its own values, and those of the run stay as they are', () => {
  const answered = {
    bars: run,
    complete: true,
    warmup: 0,
    values: { a: Float64Array.from(values), b: Float64Array.of(1, 2, 3, 4, 5) },
  };
  const bars = changed(4, { close: 20 });
  const now = carry(answered, fitOf(run, bars), { bars: 5, complete: true }, false);
  expect(now).toEqual({ a: Float64Array.of(100, 101, 102, 103, NaN), b: Float64Array.of(1, 2, 3, 4, NaN) });
  expect([...answered.values.a]).toEqual(values);
});

test('the newest price has moved: four values, and the fifth only if it may be late', () => {
  const bars = changed(4, { close: 20 });
  expect(fitOf(run, bars)).toEqual({ shift: 0, same: 4, newest: 4 });
  expect(drawn(bars, { late: false })).toEqual([100, 101, 102, 103, NaN]);
  expect(drawn(bars, { late: true })).toEqual(values);
});

test('the newest bar has closed and a new one has begun: the same, and the new one has none', () => {
  const bars = withOneMore(5);
  expect(fitOf(run, bars)).toEqual({ shift: 0, same: 4, newest: 4 });
  expect(drawn(bars, { late: false })).toEqual([100, 101, 102, 103, NaN, NaN]);
  expect(drawn(bars, { late: true })).toEqual([...values, NaN]);
});

test('the newest bar gets closed: true with the same prices: its value is late', () => {
  const closed = changed(4, { closed: true });
  expect(fitOf(run, closed)).toEqual({ shift: 0, same: 4, newest: 4 });
  expect(fitOf(closed, run)).toEqual({ shift: 0, same: 4, newest: 4 });
});

test('a closed bar is corrected: its value is not late but wrong, and so is that of one that opens again', () => {
  const closed = changed(4, { closed: true });
  for (const again of [true, undefined]) {
    expect(fitOf(closed, changed(4, { closed: again, close: 20 }))).toEqual({ shift: 0, same: 4, newest: -1 });
  }
});

test('a run that got it as closed: the next bar changes nothing, and `closed` of an older bar neither', () => {
  const closed = changed(4, { closed: true });
  expect(fitOf(closed, withOneMore(5))).toEqual({ shift: 0, same: 5, newest: 4 });
  expect(fitOf(changed(1, { closed: true }), run)).toEqual({ shift: 0, same: 5, newest: 4 });
});

test('three older bars in front: every value three places further right', () => {
  const bars = [bar(-3), bar(-2), bar(-1), ...run];
  expect(fitOf(run, bars)).toEqual({ shift: 3, same: 5, newest: 7 });
  expect(drawn(bars, { complete: false, warmup: 2 })).toEqual([NaN, NaN, NaN, NaN, NaN, 102, 103, 104]);
  // Also when all of history has been there, and when it is now: they are not the first bars any more.
  expect(drawn(bars, { warmup: 2 })).toEqual([NaN, NaN, NaN, NaN, NaN, 102, 103, 104]);
});

test('bar 2 is corrected: bars 0 and 1 keep theirs, and nothing is late', () => {
  const bars = changed(2, { close: 20 });
  expect(fitOf(run, bars)).toEqual({ shift: 0, same: 2, newest: -1 });
  expect(drawn(bars)).toEqual([100, 101, NaN, NaN, NaN]);
});

test('a bar that was missing is put between 1 and 2: the same two', () => {
  const bars = withOneMore(1.5);
  expect(fitOf(run, bars)).toEqual({ shift: 0, same: 2, newest: -1 });
  expect(drawn(bars)).toEqual([100, 101, NaN, NaN, NaN, NaN]);
});

test('a bar that was missing is put before the newest one: that one is not late, it stands elsewhere', () => {
  const bars = withOneMore(3.5);
  expect(fitOf(run, bars)).toEqual({ shift: 0, same: 4, newest: -1 });
  expect(drawn(bars)).toEqual([100, 101, 102, 103, NaN, NaN]);
});

test('a volume alone counts as a correction, and so do another time and each price', () => {
  for (const change of [{ time: 1.5 }, { open: 1 }, { high: 99 }, { low: 1 }, { close: 11.5 }, { volume: 0 }]) {
    expect(fitOf(run, changed(1, change))).toEqual({ shift: 0, same: 1, newest: -1 });
  }
});

test('the first bar is gone: nothing at all', () => {
  const gone = { shift: -1, same: 0, newest: -1 };
  expect(fitOf(run, run.slice(1))).toEqual(gone);
  expect(drawn(run.slice(1))).toEqual([NaN, NaN, NaN, NaN]);
  // Also between older ones, and without any bar.
  expect(fitOf(run, [bar(-1), ...run.slice(1)])).toEqual(gone);
  expect(fitOf(run, [bar(-1)])).toEqual(gone);
  expect(drawn([])).toEqual([]);
});

test('the newest bar is gone: the one before it was closed in the run and is open now, so three values', () => {
  expect(fitOf(run, run.slice(0, 4))).toEqual({ shift: 0, same: 3, newest: -1 });
  expect(drawn(run.slice(0, 4))).toEqual([100, 101, 102, NaN]);
  expect(drawn(run.slice(0, 2))).toEqual([100, NaN]);
  // Unless it says that it is closed.
  expect(drawn([...run.slice(0, 3), { ...run[3]!, closed: true }])).toEqual([100, 101, 102, 103]);
});

test('a run over a single bar', () => {
  const one = run.slice(0, 1);
  expect(fitOf(one, one)).toEqual({ shift: 0, same: 1, newest: 0 });
  expect(fitOf(one, [bar(0, 20)])).toEqual({ shift: 0, same: 0, newest: 0 });
  expect(drawn([bar(0, 20)], { bars: one })).toEqual([100]);
  expect(fitOf(one, [bar(-1), ...run])).toEqual({ shift: 1, same: 0, newest: 1 });
});

test('history began there, and after a reload nobody knows: the first values are hidden again', () => {
  expect(drawn(run, { complete: true, warmup: 2 })).toEqual(values);
  expect(drawn(run, { complete: false, warmup: 2 })).toEqual([NaN, NaN, 102, 103, 104]);
});

test('the run did not know that history begins there: its first values stay hidden', () => {
  const answered = { bars: run, complete: false, warmup: 2, values: { value: Float64Array.from(values) } };
  const now = carry(answered, fitOf(run, run), { bars: 5, complete: true }, true);
  expect([...now.value!]).toEqual([NaN, NaN, 102, 103, 104]);
});

test('a warmup longer than the run hides all of it, also what is late', () => {
  const bars = changed(4, { close: 20 });
  for (const warmup of [5, 1e9]) {
    expect(drawn(bars, { complete: false, warmup })).toEqual(Array(5).fill(NaN));
  }
});

test('bars that are the same objects are not read', () => {
  let reads = 0;
  const bars = generateBars(100_000).map((bar) => ({
    ...bar,
    get time() {
      reads++;
      return bar.time;
    },
    get close() {
      reads++;
      return bar.close;
    },
  }));
  expect(fitOf(bars, [...bars])).toEqual({ shift: 0, same: 100_000, newest: 99_999 });
  expect(reads).toBeLessThanOrEqual(10);
});
