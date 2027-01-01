// The numbers, against a count that is slow and simple.
import { expect, test } from 'vitest';
import { volumeStudies, type VolumeStudiesOptions } from '../../../../src/indicators/volume-studies.ts';
import { countRows, profileOf } from '../../../../src/indicators/volume-studies/profile.ts';
import { vwapFrom } from '../../../../src/indicators/volume-studies/vwap.ts';
import type { Bar } from '../../../../src/types.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const m = 60_000;
const chartOf = (options: VolumeStudiesOptions = {}) => {
  const c = new StudiesChart(volumeStudies({ controls: false, ...options }));
  c.fake.state.set({ ...c.fake.state.current, interval: '1m' });
  return c;
};

// Small integer grids only. Count each tick, then compare actual price midpoints.
function slow(bars: readonly Bar[], step: number, limit: number, percent = 70) {
  const tick = (price: number) => Math.round(price / step);
  const low = Math.min(...bars.map((b) => tick(b.low)));
  const high = Math.max(...bars.map((b) => tick(b.high)));
  const size = Math.ceil((high - low + 1) / limit);
  const rows = [];
  for (let a = low; a <= high; a += size) {
    const b = Math.min(high, a + size - 1);
    let volume = 0;
    for (let k = a; k <= b; k++) {
      for (const bar of bars) {
        if (tick(bar.low) <= k && k <= tick(bar.high)) {
          volume += (bar.volume ?? 0) / (tick(bar.high) - tick(bar.low) + 1);
        }
      }
    }
    rows.push({ low: a * step, high: b * step, volume, distance: Math.abs(a + b - low - high) });
  }
  const total = bars.reduce((n, b) => n + (b.volume ?? 0), 0);
  const tolerance = total * 1e-12;
  const peak = Math.max(...rows.map((r) => r.volume));
  const point = rows.filter((r) => peak - r.volume <= tolerance).sort((a, b) => a.distance - b.distance)[0]!;
  let i = rows.indexOf(point);
  let j = i;
  let sum = point.volume;
  while (sum + tolerance < (total * percent) / 100) {
    if (!i || (j + 1 < rows.length && rows[j + 1]!.volume > rows[i - 1]!.volume + tolerance)) {
      sum += rows[++j]!.volume;
    } else {
      sum += rows[--i]!.volume;
    }
  }
  const full = total && bars.every((b) => b.volume !== undefined);
  return { rows, point: full ? point.low : null, area: full ? [rows[i]!.low, rows[j]!.high] : null };
}

test('Compare rows, peak, area and every VWAP prefix with independent counts', () => {
  for (let i = 1; i <= 180; i++) {
    const step = [0.00000001, 0.25, 0.1, 1, 100000][i % 5]!;
    const bars = Array.from({ length: 1 + (i % 19) }, (_, j) => {
      const lo = ((i + j * 7) % 23) - 10;
      const hi = lo + ((i * j) % 11);
      return at(3 * j * m, step * lo, step * hi, (i + j) % 23 ? (19 * i + j) % 14 : undefined);
    });
    const limit = 2 + (i % 20);
    const share = 1 + (i % 100);
    const expected = slow(bars, step, limit, share);
    const actual = profileOf(countRows(bars, 0, bars.length - 1, step, limit)!, step, share);
    expect(actual.rows).toHaveLength(expected.rows.length);
    expected.rows.forEach((r, j) => {
      expect(actual.rows[j]!.volume).toBeCloseTo(r.volume, 9);
      expect(actual.rows[j]!.low / step).toBeCloseTo(r.low / step, 8);
      expect(actual.rows[j]!.high / step).toBeCloseTo(r.high / step, 8);
    });
    const ticks = (p: number) => Math.round(p / step) + 0;
    expect(actual.point ? ticks(actual.point.low) : null).toBe(expected.point === null ? null : ticks(expected.point));
    expect(actual.area && [ticks(actual.area.low), ticks(actual.area.high)]).toEqual(expected.area?.map(ticks) ?? null);
    const from = i % bars.length;
    const { values } = vwapFrom(bars, from);
    for (let j = from; j < bars.length; j++) {
      const prefix = bars.slice(from, j + 1);
      const weight = prefix.reduce((n, b) => n + b.volume!, 0);
      const expected = prefix.reduce((n, b) => n + (b.high + b.low + b.close) * b.volume!, 0) / (3 * weight);
      if (weight) {
        expect(values[j]! / step).toBeCloseTo(expected / step, 9);
      } else {
        expect(values[j]).toBeNaN();
      }
    }
  }
});

test('An exact whole tick at a large safe index stays where it traded', () => {
  const bars = [at(0, 100000, 100000, 7)];
  const step = 1e-10;
  const expected = slow(bars, step, 48);
  expect(profileOf(countRows(bars, 0, 0, step, 48)!, step, 70).point?.low).toBe(expected.point);
});

test('A small real trade is not floating point noise', () => {
  const bars = [at(0, 10, 10, 1_000_000), at(m, 11, 11, 0.0000005)];
  const expected = slow(bars, 1, 48);
  expect(profileOf(countRows(bars, 0, 1, 1, 48)!, 1, 70).rows[1]!.volume).toBe(expected.rows[1]!.volume);
});

test('A multi-tick point identifies the whole busiest price band in the legend', () => {
  const c = chartOf({ defaults: { rows: 2 } });
  const [shown] = c.frame([at(0, 10, 13, 4), at(m, 11, 11, 10)]);
  expect(c.profiles()[0]!.point).toMatchObject({ low: 10, high: 11 });
  expect(shown!.texts![0]).toContain('$11');
});

test('A prepend, log or percent scale, corrected bar and split preserve prices and weights', () => {
  const c = chartOf({ initial: [{ id: 'visible' }, { id: 'anchoredVwap', from: m }] });
  const bars = [at(m, 10, 10, 3), at(2 * m, 14, 14, 1), at(3 * m, 20, 20, 0)];
  const check = (bars: Bar[], from: number, expected: number, peak: number) => {
    c.frame(bars, { from, y: (p) => 50 - Math.log(p) });
    expect(c.api.valuesOf(c.api.active[1]!)).toMatchObject({ value: expected, open: true });
    expect(c.profiles()[0]!.point?.low).toBe(peak);
  };
  check(bars, 0, 11, 10);
  c.fake.state.set({ ...c.fake.state.current, priceLabels: 'percent', scale: 'logarithmic' });
  check([at(0, 99, 99, 999), ...bars], 1, 11, 10);
  check([bars[0]!, at(2 * m, 18, 18, 1), bars[2]!], 0, 12, 10);
  check(
    bars.map((b) => at(b.time, b.low / 2, b.high / 2, b.volume! * 2)),
    0,
    5.5,
    5,
  );
});

test('a price that nobody has traded at has no volume, and a small bar over several rows keeps its own beside a large one', () => {
  const bars = [at(0, 10, 13, 1_000_000), at(m, 20, 24, 0.0000005), at(2 * m, 30, 33, 0.1)];
  const { rows } = profileOf(countRows(bars, 0, 2, 1, 48)!, 1, 70);
  const volumeAt = (price: number) => rows.find(({ low }) => low === price)!.volume;
  expect([14, 19, 25, 29].map(volumeAt)).toEqual([0, 0, 0, 0]);
  expect(volumeAt(22) / 0.0000001).toBeCloseTo(1);
});
