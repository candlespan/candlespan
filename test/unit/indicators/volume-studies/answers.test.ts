// What a source may say, and when it is asked.
import { afterEach, expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type VolumeSource,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const m = 60_000;
const chartOf = (options: VolumeStudiesOptions = {}) => {
  const c = new StudiesChart(volumeStudies({ controls: false, ...options }));
  c.fake.state.set({ ...c.fake.state.current, interval: '1m' });
  return c;
};
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const closed = { ...at(0, 10, 12, 9), closed: true };
const price = (time = 0, volume = 9) => ({ time, prices: [{ price: 10, volume }] });
afterEach(() => void vi.useRealTimers());

test('A range inside prices is not a report of exact trades', async () => {
  vi.useFakeTimers();
  const source = {
    getVolume: () => [{ time: 0, prices: [{ low: 10, high: 11, volume: 9 }] }],
  } as unknown as VolumeSource;
  const c = chartOf({ source });
  c.frame([closed]);
  await later(150);
  const [row] = c.frame([closed]);
  expect([row!.note, c.profiles()[0]!.byPrice, c.profiles()[0]!.point?.low, c.errors.length]).toEqual([
    'estimated',
    0,
    11,
    1,
  ]);
});

test('A broker cannot override a trade price with low/high fields', async () => {
  vi.useFakeTimers();
  const trades = [{ price: 12, low: 10, high: 10, volume: 9 }];
  const c = chartOf({ source: { getVolume: () => [{ time: 0, prices: trades }] } });
  c.frame([closed]);
  await later(150);
  c.frame([closed]);
  const p = c.profiles()[0]!;
  expect(p.byPrice ? p.point!.low : 12).toBe(12);
});

test('Conflicting replies for the same bar are reported as estimated and stay estimated', async () => {
  vi.useFakeTimers();
  const c = chartOf({ source: { getVolume: () => [price(), { time: 0, prices: [{ price: 12, volume: 9 }] }] } });
  c.frame([closed]);
  await later(150);
  const [shown] = c.frame([closed]);
  expect(c.errors[0]).toContain('twice');
  expect([shown?.note, c.profiles()[0]!.byPrice, c.profiles()[0]!.point?.low]).toEqual(['estimated', 0, 11]);
});

test('A late reply cannot describe a corrected bar with a different close', async () => {
  vi.useFakeTimers();
  let send!: () => void;
  const c = chartOf({
    source: {
      getVolume: () =>
        new Promise((resolve) => {
          send = () => resolve([price()]);
        }),
    },
  });
  c.frame([closed]);
  await later(150);
  const corrected = [{ ...closed, close: 11 }];
  c.frame(corrected);
  send();
  await later(0);
  c.frame(corrected);
  expect(c.profiles()[0]!.byPrice).toBe(0);
});

test('A closed bar replaced by the same live bar can no longer use the closed report', async () => {
  vi.useFakeTimers();
  const c = chartOf({ source: { getVolume: () => [price()] } });
  c.frame([closed, at(m, 10, 10, 1)]);
  await later(150);
  c.frame([closed, at(m, 10, 10, 1)]);
  c.frame([at(0, 10, 12, 9)]);
  expect(c.profiles()[0]).toMatchObject({ open: true, byPrice: 0 });
});

test('Re-resolving the same ticker with a different tick size discards the old integer ticks', async () => {
  vi.useFakeTimers();
  const c = chartOf({ source: { getVolume: () => [price()] } });
  c.fake.state.set({ ...c.fake.state.current, info: { ...c.fake.state.current.info!, tickSize: 1 } });
  c.frame([closed]);
  await later(150);
  c.frame([closed]);
  c.fake.state.set({ ...c.fake.state.current, live: false });
  c.fake.state.set({ ...c.fake.state.current, live: true, info: { ...c.fake.state.current.info!, tickSize: 0.5 } });
  c.frame([{ ...closed }], { tickSize: 0.5 });
  expect(c.profiles()[0]!.rows.map((r) => r.low)).toEqual([10, 10.5, 11, 11.5, 12]);
  expect(c.profiles()[0]!.rows.reduce((n, r) => n + r.volume, 0)).toBeCloseTo(9);
});

test('A chart reload can resolve the same alias to a different instrument', async () => {
  vi.useFakeTimers();
  const c = chartOf({ source: { getVolume: () => [price()] } });
  c.frame([closed]);
  await later(150);
  c.frame([closed]);
  c.fake.state.set({ ...c.fake.state.current, live: false });
  c.fake.state.set({ ...c.fake.state.current, live: true, info: { ...c.fake.state.current.info!, id: 'NEW' } });
  c.frame([{ ...closed }], { symbol: { id: 'NEW' } });
  expect(c.api.valuesOf(c.api.active[0]!)).toMatchObject({ symbolId: 'NEW', profiles: [{ byPrice: 0 }] });
});

test('An omitted answer is retried on an idle chart', async () => {
  vi.useFakeTimers();
  const getVolume = vi.fn(() => []);
  const c = chartOf({ source: { getVolume } });
  c.frame([closed]);
  await later(60_151);
  expect(getVolume).toHaveBeenCalledTimes(2);
});

test('A late reply during continuous panning cannot bypass the 150 ms quiet period', async () => {
  vi.useFakeTimers();
  const bars = Array.from({ length: 620 }, (_, i) => at(i * m, 10, 12, 9));
  const calls: number[] = [];
  const c = chartOf({
    source: {
      getVolume: ({ times }) => {
        calls.push(times[0]!);
        return new Promise((resolve) => setTimeout(() => resolve([]), 100));
      },
    },
  });
  c.frame(bars, { to: 9 });
  await later(150);
  for (let i = 1; i <= 600; i++) {
    c.frame(bars, { from: i, to: i + 9 });
    await later(100);
  }
  expect(calls).toHaveLength(1);
});

test('A full detail cache must not lose the next bar to a single oversized answer', async () => {
  vi.useFakeTimers();
  const getVolume = vi.fn<VolumeSource['getVolume']>(({ times }) =>
    times.map((time) =>
      time
        ? price(time)
        : { time, prices: Array.from({ length: 100_001 }, () => ({ price: 10, volume: 9 / 100_001 })) },
    ),
  );
  const c = chartOf({ source: { getVolume } });
  c.frame([closed]);
  await later(150);
  c.frame([closed, { ...closed, time: m }]);
  await later(150);
  expect(getVolume.mock.calls.flatMap(([r]) => r.times)).toContain(m);
});

test('A source must also be asked for a separate, older fixed range', async () => {
  vi.useFakeTimers();
  const bars = Array.from({ length: 5002 }, (_, i) => at(i * m, 10, 10, 1));
  const asked: number[] = [];
  const c = chartOf({
    source: {
      getVolume: ({ times }) => {
        asked.push(...times);
        return [];
      },
    },
    initial: [{ id: 'visible' }, { id: 'fixed', from: 0, to: 0 }],
  });
  c.frame(bars, { from: 1 });
  await later(2_000);
  expect(asked.includes(0)).toBe(true);
});

test('Two source batches complete in reverse order without double counting', async () => {
  vi.useFakeTimers();
  const replies: (() => void)[] = [];
  const c = chartOf({
    source: {
      getVolume: ({ times }) =>
        new Promise((resolve) => {
          replies.push(() => resolve(times.map((t) => price(t))));
        }),
    },
  });
  const bars = Array.from({ length: 701 }, (_, i) => at(i * m, 10, 12, 9));
  c.frame(bars);
  await later(150);
  expect(replies).toHaveLength(2);
  for (const reply of replies.reverse()) {
    reply();
    await later(0);
  }
  c.frame(bars);
  expect(c.profiles()[0]).toMatchObject({
    total: 6309,
    byPrice: 700,
    rows: [{ volume: 6303 }, { volume: 3 }, { volume: 3 }],
  });
});

test('what can mean two things, or is no number, is no answer', async () => {
  vi.useFakeTimers();
  const wrong = [
    { time: 0, prices: [{ price: 10, volume: 9 }], bars: [{ low: 10, high: 10, volume: 9 }] },
    { time: 0, bars: [{ low: 10, high: 12, price: 10, volume: 9 }] },
    { time: 0, prices: [{ price: '10', volume: 9 }] },
    { time: 0, prices: null },
  ];
  for (const answer of wrong) {
    const c = chartOf({ source: { getVolume: () => [answer] } as unknown as VolumeSource });
    c.frame([closed]);
    await later(150);
    expect([c.frame([closed])[0]!.note, c.errors.length]).toEqual(['estimated', 1]);
  }
});

test('a wrong answer that comes again with every minute is told once, and an empty list is not asked for again', async () => {
  vi.useFakeTimers();
  const getVolume = vi.fn<VolumeSource['getVolume']>(() => [price(0, 5), { time: m, prices: [] }]);
  const c = chartOf({ source: { getVolume } });
  c.frame([closed, { ...closed, time: m }]);
  await later(200_000);
  expect(getVolume.mock.calls.map(([{ times }]) => times)).toEqual([[0, m], [0], [0], [0]]);
  expect(c.errors.filter((error) => error.includes('cannot be right'))).toHaveLength(1);
});

test('nobody is asked again once the study is gone', async () => {
  vi.useFakeTimers();
  const getVolume = vi.fn(() => []);
  const c = chartOf({ source: { getVolume } });
  c.frame([closed]);
  await later(200);
  c.api.remove(c.api.active[0]!);
  await later(200_000);
  expect(getVolume).toHaveBeenCalledTimes(1);
});
