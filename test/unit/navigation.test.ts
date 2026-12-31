import { afterEach, expect, test, vi } from 'vitest';
import type { Frame, Painter } from '../../src/module-types.ts';
import { navigation, type NavigationApi } from '../../src/navigation.ts';
import type { Interval } from '../../src/types.ts';
import { bar } from '../helpers/bars.ts';
import { FakeChart } from '../helpers/fake-module.ts';
import { stubPage } from '../helpers/stub-page.ts';

afterEach(() => vi.unstubAllGlobals());

const HOUR = 3_600_000;
const START = Date.UTC(2026, 2, 16);
const everyDay = (...hours: number[]) => [0, 24].flatMap((day) => hours.map((hour) => day + hour));

test.each<[Interval, number[], number]>([
  ['5h', everyDay(0, 5, 10, 15, 20), 5], // the one from 20:00 on ends at midnight
  ['4h', everyDay(2, 6, 10, 14, 18, 22), 5], // the one from 22:00 on has midnight in it
])('goTo a day on %s marks the bar that has its midnight', async (interval, opens, marked) => {
  stubPage();
  const chart = new FakeChart();
  chart.state.set({ ...chart.state.current, interval });
  Object.assign(chart, { show: async () => true });
  chart.host.set([navigation({ controls: false })]);
  await (chart.host.apis.navigation as NavigationApi).goTo('2026-03-17');
  const line = vi.fn<Painter['line']>();
  const bars = opens.map((hour) => bar(START + hour * HOUR));
  const frame = { bars, from: 0, to: bars.length - 1, x: (i: number) => i, height: 100, theme: {} };
  const painter = { line, text() {} };
  for (const { layers } of chart.host.panes) {
    for (const layer of layers) {
      layer.draw(painter as unknown as Painter, frame as unknown as Frame);
    }
  }
  expect(line.mock.calls.map(([points]) => points[0])).toEqual([marked]);
});
