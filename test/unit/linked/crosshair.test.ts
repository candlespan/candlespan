// The line that linked charts show for the pointer in one of them.
import { expect, test } from 'vitest';
import { linked, type LinkedApi } from '../../../src/linked.ts';
import type { CrosshairAt } from '../../../src/module-types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

const BARS = [bar(Date.parse('2026-03-12')), bar(Date.parse('2026-03-13'))];

/** Charts of the same days. `now` is the line that each one shows for the pointer in another one. */
function setup(count: number) {
  const link = linked();
  const charts = Array.from({ length: count }, () => {
    const chart = new FakeChart();
    const own = { now: null as CrosshairAt | null, point: (_: CrosshairAt | null) => {}, api: {} as LinkedApi };
    const { link: rest } = chart;
    chart.link = (...given) => ({
      ...rest(...given),
      crosshair: { watch: (listener) => void (own.point = listener), show: (at) => void (own.now = at) },
    });
    chart.host.set([link]);
    const { info, interval } = chart.state.current;
    chart.host.panes[0]!.layers[0]!.update!({ bars: BARS, interval, symbol: info!, complete: true, waited: 0 });
    own.api = chart.host.apis.linked as LinkedApi;
    expect(chart.errors).toEqual([]);
    return own;
  });
  return { charts, lines: () => charts.map(({ now }) => now && now.index) };
}

test('switched off where the pointer stands: the line leaves the other charts at once', () => {
  const { charts, lines } = setup(3);
  charts[0]!.point({ index: 1, price: 10 });
  expect(lines()).toEqual([null, 1, 1]);
  charts[0]!.api.set({ crosshair: false });
  expect(lines()).toEqual([null, null, null]);
});

test('switched off and on in another chart: only that one loses the line, and has it again at once', () => {
  const { charts, lines } = setup(3);
  charts[0]!.point({ index: 1, price: 10 });
  charts[1]!.api.set({ crosshair: false });
  expect(lines()).toEqual([null, null, 1]);
  charts[1]!.api.set({ crosshair: true });
  expect(lines()).toEqual([null, 1, 1]);
});

test('another setting leaves the line where it is', () => {
  const { charts, lines } = setup(2);
  charts[0]!.point({ index: 0, price: 10 });
  charts[0]!.api.set({ symbol: false });
  charts[1]!.api.set({ symbol: false });
  expect(lines()).toEqual([null, 0]);
});
