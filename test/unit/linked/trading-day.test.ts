// The hours of the datafeed reach the line that linked charts share.
import { expect, test } from 'vitest';
import { linked } from '../../../src/linked.ts';
import type { CrosshairAt } from '../../../src/module-types.ts';
import type { Interval, SymbolInfo } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

function add(link: ReturnType<typeof linked>, interval: Interval, times: string[], changes: Partial<SymbolInfo>) {
  const chart = new FakeChart();
  const own = { now: null as CrosshairAt | null, point: (_: CrosshairAt | null) => {} };
  const { link: rest } = chart;
  chart.link = (...given) => ({
    ...rest(...given),
    crosshair: { watch: (listener) => void (own.point = listener), show: (at) => void (own.now = at) },
  });
  chart.host.set([link]);
  const symbol = { ...chart.state.current.info!, timezone: 'America/New_York', ...changes };
  const bars = times.map((time) => bar(Date.parse(time)));
  chart.host.panes[0]!.layers[0]!.update!({ bars, interval, symbol, complete: true, waited: 0 });
  expect(chart.errors).toEqual([]);
  return own;
}

test('the evening of a future marks its next day, with the price only for the same symbol', () => {
  const link = linked();
  const hours = { week: { tue: ['18:00-17:00'], wed: ['18:00-17:00'] } };
  const days = ['2026-12-22', '2026-12-23'];
  const hourly = add(link, '1h', ['2026-12-22T15:00Z', '2026-12-22T23:00Z'], { hours });
  const [daily, other] = [add(link, '1D', days, { hours }), add(link, '1D', days, { id: 'OTHER' })];
  hourly.point({ index: 0, price: 10 });
  expect([daily.now, other.now]).toEqual([
    { index: 0, price: 10 },
    { index: 0, price: null },
  ]);
  hourly.point({ index: 1, price: 10 });
  expect([daily.now, other.now]).toEqual([
    { index: 1, price: 10 },
    { index: 1, price: null },
  ]);
  daily.point({ index: 1, price: 11 });
  expect(hourly.now).toEqual({ index: 1, price: 11 });
});
