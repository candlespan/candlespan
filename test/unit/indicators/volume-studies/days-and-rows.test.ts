// Which day a row speaks of, and which row says that numbers are estimates.
import { expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type VolumeSource,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const m = 60_000;
const h = 60 * m;
const day = 24 * h;
const chartOf = (options: VolumeStudiesOptions = {}) => {
  const c = new StudiesChart(volumeStudies({ controls: false, ...options }));
  c.fake.state.set({ ...c.fake.state.current, interval: '1m' });
  return c;
};
const closed = { ...at(0, 10, 12, 9), closed: true };

test('Crosshair in a day with unloaded opening must not quote the next day', () => {
  const c = chartOf({ initial: [{ id: 'sessions' }] });
  c.frame([at(12 * h, 10, 10, 1), at(day, 70, 70, 1)], { complete: false });
  expect(c.fake.host.panes[0]!.layers[0]!.legend!(0)?.values).toEqual([]);
});

test('Reusing the same session profiles takes linear work', () => {
  let reads = 0;
  const bars = Array.from({ length: 1_000 }, (_, i) => ({
    ...at(i * day, 10, 10, 1),
    get time() {
      reads++;
      return i * day;
    },
  }));
  const c = chartOf({ initial: [{ id: 'sessions' }] });
  c.frame(bars, { interval: '1h' });
  reads = 0;
  c.frame(bars, { interval: '1h' });
  expect(reads).toBeLessThan(20 * bars.length);
});

test('An exchange midnight spans a 23-hour DST day, 25-hour DST day and gaps', () => {
  for (const [midnight, hours] of [
    [Date.UTC(2026, 2, 8, 5), 23],
    [Date.UTC(2026, 10, 1, 4), 25],
  ] as const) {
    const c = chartOf({ initial: [{ id: 'sessions' }] });
    c.frame(
      [0, hours - 1, hours].map((k) => at(midnight + k * h, 1, 1, 1)),
      { interval: '1h', symbol: { timezone: 'America/New_York' } },
    );
    expect(c.profiles().map((p) => p.bars)).toEqual([2, 1]);
  }
});

test('A partial first profile must not suppress the only estimate label on another one', () => {
  const c = chartOf({ initial: [{ id: 'visible' }, { id: 'fixed', from: 0, to: 0 }] });
  const rows = c.frame([closed, at(m, 30, 30)]);
  expect(rows.map((r) => r.note)).toContain('estimated');
});

test('a day whose opening is not loaded says so', () => {
  const c = chartOf({ initial: [{ id: 'sessions' }] });
  const [shown] = c.frame([at(12 * h, 10, 10, 1), at(13 * h, 10, 10, 1)], { complete: false });
  expect([shown!.texts, shown!.note, shown!.boxes]).toEqual([[], 'start of the day not loaded', []]);
});

test('days that are too narrow to be seen are not counted, and the row says what helps', () => {
  const c = chartOf({ initial: [{ id: 'sessions' }] });
  const days = Array.from({ length: 30 }, (_, i) => at(i * day, 10, 10, 1));
  const [narrow] = c.frame(days, { interval: '1h', barWidth: 3 });
  expect([narrow!.note, narrow!.boxes, c.profiles(), narrow!.history]).toEqual(['zoom in to see the days', [], [], 0]);
  c.frame(days, { interval: '1h', barWidth: 4 });
  expect(c.profiles()).toHaveLength(30);
});

test('at each bar the first row with an estimate says it', async () => {
  vi.useFakeTimers();
  const known = { ...at(0, 10, 10, 1), closed: true };
  const source: VolumeSource = { getVolume: () => [{ time: 0, prices: [{ price: 10, volume: 1 }] }] };
  const c = chartOf({ source, initial: [{ id: 'sessions' }, { id: 'visible' }] });
  const bars = [known, at(day, 30, 40, 1)];
  c.frame(bars, { interval: '1h' });
  await vi.advanceTimersByTimeAsync(150);
  c.frame(bars, { interval: '1h' });
  const notesAt = (index: number) => c.fake.host.panes[0]!.layers.map((layer) => layer.legend?.(index)?.note?.text);
  expect([notesAt(0), notesAt(1)]).toEqual([
    [undefined, 'estimated'],
    ['estimated', undefined],
  ]);
  vi.useRealTimers();
});
