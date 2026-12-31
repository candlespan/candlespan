import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type VolumeDetail,
  type VolumeRequest,
  type VolumeSource,
} from '../../../../src/indicators/volume-studies.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** The second one can still change. */
const BARS = [at(1, 10, 12, 9), at(2, 11, 11, 4)];
const later = (milliseconds: number) => vi.advanceTimersByTimeAsync(milliseconds);

function chartWith(answer: (request: VolumeRequest, signal: AbortSignal) => unknown) {
  const getVolume = vi.fn<(request: VolumeRequest, signal: AbortSignal) => unknown>(answer);
  const source = { getVolume } as VolumeSource;
  const chart = new StudiesChart(volumeStudies({ controls: false, source }));
  const profile = () => chart.profiles()[0]!;
  return {
    chart,
    getVolume,
    source,
    profile,
    volumes: () => profile().rows.map(({ volume }) => volume),
    asked: () => getVolume.mock.calls.map(([{ times }]) => times),
  };
}

/** The bars of the design: 9 of volume from 10 to 12, and one that closes everything. */
const closed = [BARS[0]!, { ...at(2, 11, 11, 0), closed: true }];

test.each<[string, Omit<VolumeDetail, 'time'>, number[], number]>([
  [
    'by price, also twice at the same one',
    {
      prices: [
        { price: 10, volume: 2 },
        { price: 10, volume: 3 },
        { price: 12, volume: 4 },
      ],
    },
    [5, 0, 4],
    1,
  ],
  [
    'in smaller bars',
    {
      bars: [
        { low: 10, high: 10, volume: 3 },
        { low: 12, high: 12, volume: 6 },
      ],
    },
    [3, 0, 6],
    0,
  ],
])('what the source knows takes the place of the estimate: %s', async (_, detail, wanted, byPrice) => {
  const { chart, getVolume, volumes, profile } = chartWith(() => [{ time: 1, ...detail }]);
  chart.frame(BARS);
  expect([getVolume.mock.calls.length, volumes()]).toEqual([0, [3, 7, 3]]);
  await later(150);
  expect(getVolume.mock.calls.map(([request]) => request)).toEqual([{ symbolId: 'AAPL', interval: '1m', times: [1] }]);
  chart.frame(BARS);
  // The bar that is still open is an estimate.
  expect([volumes(), profile().byPrice]).toEqual([wanted.map((volume, i) => volume + (i === 1 ? 4 : 0)), byPrice]);
  await later(10_000);
  expect(getVolume).toHaveBeenCalledTimes(1);
});

test('with all bars by price nothing says "estimated", and their volume can come from there', async () => {
  const { chart } = chartWith(({ times }) =>
    times.map((time) => ({ time, prices: [{ price: 11, volume: time === 1 ? 9 : 0 }] })),
  );
  const bars = [at(1, 10, 12), closed[1]!];
  expect(chart.frame(bars)[0]!.note).toBe('volume of 1 of 2 bars');
  await later(150);
  expect(chart.frame(bars)[0]).toMatchObject({ note: undefined, texts: ['POC $11', 'VA $11 to $11'] });
});

test.each<[string, unknown, string]>([
  [
    'another volume than that of the bar',
    [{ time: 1, prices: [{ price: 10, volume: 8 }] }],
    'its volume is 8, and that of the bar 9',
  ],
  [
    'a price outside of the bar',
    [{ time: 1, prices: [{ price: 13, volume: 9 }] }],
    'entry 0 is at 13, and the bar at 10 to 12',
  ],
  ['a smaller bar upside down', [{ time: 1, bars: [{ low: 12, high: 10, volume: 9 }] }], 'entry 0 is at 12 to 10'],
  ['a negative volume', [{ time: 1, prices: [{ price: 10, volume: -9 }] }], '"volume" must be 0 or more, got -9'],
  ['no list in it', [{ time: 1 }], 'it needs a list "prices" or "bars"'],
  ['a bar that nobody has asked for', [{ time: 7, prices: [] }], 'the entry with the time 7: nobody has asked for it'],
  ['no list', { time: 1 }, 'it must be a list'],
])('what cannot be right keeps the estimate and is told: %s', async (_, answer, why) => {
  const { chart, volumes } = chartWith(() => answer);
  chart.frame(BARS);
  await later(150);
  chart.frame(BARS);
  expect(volumes()).toEqual([3, 7, 3]);
  expect(chart.errors).toEqual([expect.stringContaining(why)]);
});

test('a source that fails or never answers is told once, takes nothing away, and is asked again after a minute', async () => {
  let turn = 0;
  const { chart, getVolume, volumes } = chartWith((_, signal) => {
    if (++turn === 1) {
      throw new Error('away');
    }
    if (turn === 2) {
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    }
    return [{ time: 1, prices: [{ price: 10, volume: 9 }] }];
  });
  const look = async (wait: number) => {
    chart.frame(BARS);
    await later(wait);
  };
  await look(150);
  await look(59_000);
  expect(getVolume).toHaveBeenCalledTimes(1);
  await look(1500);
  await look(1500);
  expect([getVolume.mock.calls.length, volumes()]).toEqual([2, [3, 7, 3]]);
  await later(10_000);
  expect(getVolume.mock.calls[1]![1].aborted).toBe(true);
  await later(60_000);
  await look(150);
  chart.frame(BARS);
  expect(volumes()).toEqual([9, 4, 0]);
  expect(chart.errors).toEqual([
    'Module "volumeStudies": "getVolume" of the source failed, so the volume profile stays an estimate: away',
  ]);
});

test('an answer for another symbol, and one for a bar that has changed since, do not count', async () => {
  const answers: ((answer: unknown) => void)[] = [];
  const { chart, getVolume, volumes } = chartWith(() => new Promise((resolve) => answers.push(resolve)));
  chart.frame(BARS);
  await later(150);
  chart.fake.update({ symbol: 'MSFT' });
  expect(getVolume.mock.calls[0]![1].aborted).toBe(true);
  chart.frame(BARS);
  await later(150);
  answers[0]!([{ time: 1, prices: [{ price: 10, volume: 9 }] }]);
  await later(0);
  chart.frame(BARS);
  expect(volumes()).toEqual([3, 7, 3]);
  answers[1]!([{ time: 1, prices: [{ price: 10, volume: 9 }] }]);
  await later(0);
  chart.frame([at(1, 10, 12, 12), BARS[1]!]);
  expect(volumes()).toEqual([4, 8, 4]);
});

test('asks when the chart rests, 500 at once, two requests side by side, the newest first and 5,000 at most', async () => {
  const answers: (() => void)[] = [];
  const { chart, asked, getVolume } = chartWith(
    ({ times }) =>
      new Promise((resolve) =>
        answers.push(() => resolve(times.map((time) => ({ time, prices: [{ price: 10, volume: 1 }] })))),
      ),
  );
  const bars = Array.from({ length: 6001 }, (_, i) => at(i, 10, 10, 1));
  for (let from = 0; from < 5; from++) {
    chart.frame(bars, { from });
    await later(100);
  }
  expect(getVolume).not.toHaveBeenCalled();
  await later(50);
  expect(asked().map((times) => [times.length, times[0], times.at(-1)])).toEqual([
    [500, 5500, 5999],
    [500, 5000, 5499],
  ]);
  for (let i = 0; i < 20; i++) {
    for (const answer of answers.splice(0)) {
      answer();
    }
    await later(150);
  }
  const all = asked().flat();
  // The newest 5,000 have the open one in them, which is not asked for.
  expect([all.length, Math.min(...all), new Set(all).size]).toEqual([4999, 1001, 4999]);
});

test('another source counts at once, and without one all are estimates again', async () => {
  const { chart, volumes } = chartWith(() => [{ time: 1, prices: [{ price: 10, volume: 9 }] }]);
  const look = async () => {
    chart.frame(BARS);
    await later(150);
    chart.frame(BARS);
    return volumes();
  };
  expect(await look()).toEqual([9, 4, 0]);
  chart.api.update({ source: { getVolume: () => [{ time: 1, prices: [{ price: 12, volume: 9 }] }] } });
  expect(await look()).toEqual([0, 4, 9]);
  chart.api.update({ source: undefined });
  expect(await look()).toEqual([3, 7, 3]);
  expect(() => chart.api.update({ source: {} as VolumeSource })).toThrow('needs a function "getVolume"');
});
