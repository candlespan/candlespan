// When the source of a broker is asked for the inside of the bars, and which answers may still count.
import { expect, test, vi } from 'vitest';
import { Details } from '../../../../src/indicators/volume-studies/details.ts';
import type { Data, Range } from '../../../../src/indicators/volume-studies/ranges.ts';
import { ShownValues } from '../../../../src/indicators/volume-studies/shown-values.ts';
import type { StudyValues, VolumeRequest, VolumeSource } from '../../../../src/indicators/volume-studies/types.ts';
import type { Bar, Interval } from '../../../../src/types.ts';
import { FakeClock } from '../../../helpers/fake-clock.ts';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const closed = (time: number, low = 10, high = 10): Bar => ({
  time,
  open: low,
  high,
  low,
  close: high,
  volume: high - low + 1,
  closed: true,
});
const barsOf = (count: number, low?: number, high?: number) =>
  Array.from({ length: count }, (_, i) => closed(i, low, high));
/** One of volume at each tick. */
const wholeOf = (bar: Bar) => ({
  time: bar.time,
  prices: Array.from({ length: bar.high - bar.low + 1 }, (_, i) => ({ price: bar.low + i, volume: 1 })),
});

function detailsOf(answer: (request: VolumeRequest, signal: AbortSignal) => unknown) {
  const clock = new FakeClock();
  const getVolume = vi.fn<(request: VolumeRequest, signal: AbortSignal) => unknown>(answer);
  const around = { report: vi.fn<(error: Error) => void>(), changed: vi.fn<() => void>() };
  const details = new Details(clock, around);
  const source = { getVolume } as VolumeSource;
  details.use(source);
  const dataOf = (
    bars: readonly Bar[],
    { interval = '1m', tickSize = 1, id = 'ACME' }: { interval?: Interval; tickSize?: number; id?: string } = {},
  ) => ({ bars, interval, complete: true, symbol: { id, tickSize } }) as unknown as Data;
  return {
    clock,
    getVolume,
    around,
    details,
    source,
    want: (
      bars: readonly Bar[],
      ranges: readonly Range[] = [{ from: 0, to: bars.length - 1 }],
      info?: Parameters<typeof dataOf>[1],
      key = 'a',
    ) => details.want(key, dataOf(bars, info), ranges),
    asked: () => getVolume.mock.calls.map(([{ times }]) => times),
    reports: () => around.report.mock.calls.map(([{ message }]) => message),
    known: (bars: readonly Bar[]) => bars.filter((_, i) => details.of(bars, i)).length,
    async pass(milliseconds: number) {
      clock.advance(milliseconds);
      await settle();
    },
  };
}
const answers =
  (bars: readonly Bar[]) =>
  ({ times }: VolumeRequest) =>
    times.map((time) => wholeOf(bars.find((bar) => bar.time === time)!));

test('a chart that is painted with every price asks all the same, once, and one that is dragged when it rests', async () => {
  const bars = barsOf(4);
  const { want, pass, asked, around } = detailsOf(answers(bars));
  for (let i = 0; i < 4; i++) {
    want(bars, [{ from: 0, to: 1 }]);
    await pass(50);
  }
  expect([asked(), around.changed.mock.calls.length]).toEqual([[[0, 1]], 1]);
  for (const from of [1, 2]) {
    want(bars, [{ from, to: 3 }]);
    await pass(100);
  }
  expect(asked()).toHaveLength(1);
  want(bars, [{ from: 2, to: 2 }]);
  await pass(100);
  expect(asked()).toHaveLength(1);
  await pass(50);
  expect(asked()).toEqual([[0, 1], [2]]);
});

test('an answer in other ticks or of another interval does not count, although the bars look the same', async () => {
  const bars = barsOf(2);
  for (const other of [{ tickSize: 0.5 }, { interval: '5m' }, { id: 'OTHER' }] as const) {
    const { details, want, pass, known } = detailsOf(answers(bars));
    want(bars);
    await pass(150);
    expect(known(bars)).toBe(2);
    const { version } = details;
    want(bars, undefined, other);
    expect([known(bars), details.version !== version]).toEqual([0, true]);
  }
});

test('the same source again asks for nothing anew, and without one nothing is asked', async () => {
  const bars = barsOf(2);
  const { details, source, want, pass, asked, known } = detailsOf(answers(bars));
  want(bars);
  await pass(150);
  details.use(source);
  expect([known(bars), details.isOn]).toEqual([2, true]);
  details.use(undefined);
  want(bars);
  await pass(1000);
  expect([known(bars), details.isOn, asked().length]).toEqual([0, false, 1]);
});

test('a study that is gone is asked for no more', async () => {
  const bars = barsOf(4);
  const { details, want, pass, asked } = detailsOf(answers(bars));
  want(bars, [{ from: 0, to: 0 }], {}, 'a');
  want(bars, [{ from: 2, to: 3 }], {}, 'b');
  details.forget('a');
  await pass(150);
  expect(asked()).toEqual([[2, 3]]);
});

test('who goes through a long history gets the details there too: those of bars out of sight make room', async () => {
  // 240 of them have half of all that is kept.
  const bars = barsOf(720, 1, 210);
  const { want, pass, known, asked } = detailsOf(answers(bars));
  for (const from of [480, 240, 0]) {
    want(bars, [{ from, to: from + 239 }]);
    await pass(150);
    expect([from, known(bars.slice(from, from + 240))]).toEqual([from, 240]);
    await pass(150);
  }
  // And back again, where they have gone.
  const before = asked().length;
  want(bars, [{ from: 480, to: 719 }]);
  await pass(150);
  await pass(150);
  expect([known(bars.slice(480)), asked().length > before]).toEqual([240, true]);
});

test('what has no room at all stays an estimate, and is not asked for again and again', async () => {
  const bars = barsOf(500, 1, 250);
  const { want, pass, known, asked } = detailsOf(answers(bars));
  want(bars);
  await pass(150);
  for (let i = 0; i < 30; i++) {
    await pass(9000);
  }
  expect([known(bars), asked().length]).toEqual([400, 1]);
});

test('a source that fails, works and fails again is told twice, and a late answer with its limit', async () => {
  let turn = 0;
  const bars = barsOf(3);
  const { want, pass, reports } = detailsOf((request) => {
    if (++turn === 1) {
      return new Promise(() => {});
    }
    if (turn === 3) {
      throw new Error('away');
    }
    return answers(bars)(request);
  });
  want(bars, [{ from: 0, to: 0 }]);
  await pass(150);
  await pass(10_000);
  expect(reports()).toEqual([
    '"getVolume" of the source failed, so the volume profile stays an estimate: no answer within 10 seconds',
  ]);
  await pass(60_000);
  await pass(150);
  want(bars, [{ from: 1, to: 1 }]);
  await pass(150);
  expect([turn, reports().length]).toEqual([3, 2]);
});

test('entries that cannot be right are told once for a symbol, also after good ones', async () => {
  const bars = barsOf(3);
  const { want, pass, reports } = detailsOf(({ times }) =>
    times[0] === 0
      ? answers(bars)({ times } as VolumeRequest)
      : times.map((time) => ({ time, prices: [{ price: 99, volume: 1 }] })),
  );
  for (const i of [0, 1, 2]) {
    want(bars, [{ from: i, to: i }]);
    await pass(150);
    await pass(150);
  }
  expect(reports()).toEqual([expect.stringMatching(/^1 entries of "getVolume" cannot be right/)]);
});

test('at the end nothing is asked any more, and what is on its way is stopped', async () => {
  const bars = barsOf(3);
  const signals: AbortSignal[] = [];
  const { details, want, pass, asked, around } = detailsOf(
    (_, signal) => (signals.push(signal), new Promise(() => {})),
  );
  want(bars, [{ from: 0, to: 0 }]);
  await pass(150);
  want(bars, [{ from: 1, to: 1 }]);
  details.clear();
  await pass(120_000);
  expect([asked().length, signals[0]!.aborted, around.report.mock.calls]).toEqual([1, true, []]);
});

test('who watches the numbers of a study hears them now, later once for all that has changed, and nothing after the end', () => {
  const clock = new FakeClock();
  const report = vi.fn<(cause: unknown) => void>();
  const shown = new ShownValues(clock, report);
  const [one, other] = [{ id: 'visible' }, { id: 'visible' }] as unknown as StudyValues[];
  const heard: (StudyValues | null)[] = [];
  shown.watch('b', () => {
    throw new Error('mine');
  });
  const stop = shown.watch('a', (values) => heard.push(values));
  expect(heard).toEqual([null]);
  shown.set('a', other!);
  shown.set('a', one!);
  // Not in the middle of a frame.
  expect(heard).toHaveLength(1);
  clock.advance(0);
  expect([heard.length, heard[1] === one]).toEqual([2, true]);
  // Another study says nothing about this one.
  shown.set('b', other!);
  clock.advance(0);
  expect([heard.length, report.mock.calls.length]).toEqual([2, 2]);
  shown.set('a', null);
  clock.advance(0);
  expect([heard.at(-1), shown.of('a')]).toEqual([null, null]);
  stop();
  shown.set('a', one!);
  clock.advance(0);
  expect(heard).toHaveLength(3);
  const last = vi.fn<() => void>();
  shown.watch('a', last);
  shown.set('a', other!);
  shown.end();
  clock.advance(0);
  expect([last.mock.calls.length, clock.waiting]).toEqual([1, 0]);
});
