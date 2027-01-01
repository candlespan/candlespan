import { afterEach, expect, test, vi } from 'vitest';
import { resolveConfig } from '../../src/chart/config.ts';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import { ViewState } from '../../src/chart/view-state.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import { ShowPlace } from '../../src/places/show-place.ts';
import { places } from '../../src/places.ts';
import { PriceAxis } from '../../src/scale/price-axis.ts';
import { PRICES } from '../../src/scale/scale-in-use.ts';
import { visibleRange } from '../../src/scale/view.ts';
import { timeTravel } from '../../src/time-travel.ts';
import type { ChartState, Interval } from '../../src/types.ts';
import { showTimes } from '../../src/view/times.ts';
import { bar } from '../helpers/bars.ts';

const WIDTH = 744;
const HOUR = 3_600_000;
afterEach(() => void vi.useRealTimers());

const iso = (time: number) => new Date(time).toISOString().slice(0, 16);

/** The way back in time over all the bars that there are, with frames by hand. The last text on the chart is in `said`. */
function charted(times: readonly number[], interval: Interval, timezone = 'America/New_York') {
  const config = resolveConfig({});
  const viewState = new ViewState({ ...config.view, barWidth: 8, rightBars: 5 });
  const place = new ShowPlace({ viewState, limits: () => config.view, margin: () => 0.1, redraw() {} });
  const drawn = { bars: times.map((time) => bar(time)), interval, complete: true, tickSize: 0.01, future: null };
  const frame = () => {
    // As in a chart: it has no bars then.
    if (state.status === 'failed' || state.status === 'empty') {
      return place.end();
    }
    const panes = [{ axis: new PriceAxis({ min: 5, max: 15 }, 100) }];
    place.settle({ width: WIDTH, view: viewState.shown, panes, scale: PRICES } as unknown as FrameLayout, drawn);
  };
  const chart = {
    viewState,
    said: null as string | null,
    /** Until then no frame comes. */
    loading: Promise.resolve(),
    state: () => state,
    /** Another state of the chart. */
    tell: (_: Partial<ChartState>): void => {},
    /** The first bar in the plot. */
    first: () => iso(times[visibleRange(viewState.shown, WIDTH, times.length)!.from]!),
    last: () => iso(times[visibleRange(viewState.shown, WIDTH, times.length)!.to]!),
  };
  const loaded = { symbol: 'A', interval, info: { timezone }, status: 'ready', language: { locale: 'en-US' } };
  let state = loaded as unknown as ChartState;
  const travel = timeTravel(
    {
      main: { addLayer: (layer: { update(data: unknown): void }) => layer.update(drawn) },
      text: (english: string, values: Record<string, string> = {}) =>
        english.replace(/\{(\w+)\}/g, (_, name: string) => values[name]!),
      notice: (text: string | null) => void (chart.said = text),
      watch(listener: (state: ChartState) => void) {
        chart.tell = (changes) => listener((state = { ...state, ...changes }));
        listener(state);
      },
      async show(_: unknown, asked: Parameters<ShowPlace['ask']>[0]) {
        const answer = place.ask(asked, { left: false });
        await chart.loading;
        for (let i = 0; i < 6; i++) {
          frame();
        }
        return answer;
      },
    } as unknown as ModuleChart,
    places,
  );
  return Object.assign(chart, { travel });
}

/** March 2026 in New York, 09:30 to 16:00 from Monday to Friday, in bars of 30 minutes. */
const stock = [9, 10, 11, 12, 13, 16, 17, 18, 19, 20].flatMap((day) =>
  Array.from({ length: 13 }, (_, i) => Date.UTC(2026, 2, day, 13, 30) + (i * HOUR) / 2),
);

test('the day of the very first bar can be reached, and the day before cannot', async () => {
  const chart = charted(stock, '30m');
  expect([await chart.travel.go('2026-03-09'), chart.said, chart.first()]).toEqual([true, null, '2026-03-09T13:30']);
  expect([await chart.travel.go('2026-03-08'), chart.said]).toEqual([false, 'No prices before Mar 9, 2026']);
});

test('a range from the day of the very first bar is whole', async () => {
  const chart = charted(stock, '30m');
  expect(await showTimes(chart.travel, { from: '2026-03-09', to: '2026-03-10' })).toBe(true);
  expect([chart.said, chart.first(), chart.last()]).toEqual([null, '2026-03-09T13:30', '2026-03-10T19:30']);
});

test('a moment before the very first bar cannot be reached, on its day too', async () => {
  const chart = charted(stock, '30m');
  expect([await chart.travel.go(stock[0]! - 1), chart.said]).toEqual([false, 'No prices before Mar 9, 2026']);
});

test('a day of the first month, whose bar has the date of its first trading day', async () => {
  const months = Array.from({ length: 24 }, (_, i) => Date.UTC(2024, i, i ? 1 : 2));
  const chart = charted(months, '1M');
  expect([await chart.travel.go('2024-01-01'), chart.said]).toEqual([true, null]);
  expect([await chart.travel.go('2023-12-31'), chart.said]).toEqual([false, 'No prices before Jan 2, 2024']);
});

test('a range that ends before the very first bar shows that bar', async () => {
  const months = Array.from({ length: 130 }, (_, i) => Date.UTC(2024, i, i ? 1 : 2));
  const within = charted(months, '1M');
  expect(await showTimes(within.travel, { from: '2024-01-01', to: '2024-01-01' })).toBe(true);
  expect([within.said, within.first()]).toEqual([null, '2024-01-02T00:00']);
  const before = charted(months, '1M');
  expect(await showTimes(before.travel, { from: '2023-11-01', to: '2023-12-01' })).toBe(false);
  expect([before.said, before.first()]).toEqual(['No prices before Jan 2, 2024', '2024-01-02T00:00']);
});

test('the text about a long way back goes when the first day is there', async () => {
  vi.useFakeTimers();
  const chart = charted(stock, '30m');
  let arrive = () => {};
  chart.loading = new Promise((resolve) => (arrive = resolve));
  const isShown = chart.travel.go('2026-03-09');
  vi.advanceTimersByTime(500);
  expect(chart.said).toBe('Loading back to Mar 9, 2026');
  arrive();
  expect([await isShown, chart.said]).toEqual([true, null]);
});

test('a trader who moves the chart meanwhile keeps the place', async () => {
  const chart = charted(stock, '30m');
  const isShown = chart.travel.go('2026-03-12');
  chart.viewState.place({ barWidth: 8, rightOffset: -10 });
  expect([await isShown, chart.said, chart.viewState.shown.rightOffset]).toEqual([false, null, -10]);
});

test.each([
  ['west of UTC', 'America/New_York', '2026-03-09T00:00Z', 'Mar 8, 2026'],
  ['east of UTC', 'Asia/Tokyo', '2026-03-08T15:00Z', 'Mar 9, 2026'],
])('the chart says where the prices begin with the day of the exchange, %s', async (_, timezone, first, day) => {
  const hours = Array.from({ length: 200 }, (_, i) => Date.parse(first) + i * HOUR);
  const chart = charted(hours, '1h', timezone);
  expect([await chart.travel.go('2026-01-01'), chart.said]).toEqual([false, `No prices before ${day}`]);
});

test('a daily bar has its own date everywhere', async () => {
  const days = Array.from({ length: 200 }, (_, i) => Date.UTC(2026, 2, 9 + i));
  const chart = charted(days, '1D');
  expect([await chart.travel.go('2026-01-01'), chart.said]).toEqual([false, 'No prices before Mar 9, 2026']);
});

const LOADING = { info: null, status: 'loading' } as const;
/** The answer if there is one by now. */
const answerOf = (asked: Promise<boolean>) =>
  Promise.race([asked, new Promise((resolve) => setTimeout(resolve, 0, 'none'))]);

test.each([
  ['whose symbol cannot be resolved', false],
  ['whose bars do not come', true],
])('a chart %s: false, and it goes there if that works later', async (_, isResolved) => {
  const chart = charted(stock, '30m');
  const { info } = chart.state();
  chart.tell(LOADING);
  const waiting = showTimes(chart.travel, { from: '2026-03-09', to: '2026-03-09' });
  chart.tell(LOADING); // once more, which is no failure
  expect(await answerOf(waiting)).toBe('none');
  chart.tell({ info: isResolved ? info : null, status: 'failed' });
  expect(await answerOf(waiting)).toBe(false);
  expect(await answerOf(showTimes(chart.travel, { from: stock[13]!, to: stock[38]! }))).toBe(false);
  chart.tell({ info, status: 'ready' });
  await answerOf(waiting);
  // Two days of 13 bars, from edge to edge.
  expect(chart.viewState.shown.barWidth).toBeCloseTo(WIDTH / 26);
});

test('a symbol without any bars: false', async () => {
  const chart = charted(stock, '30m');
  chart.tell({ status: 'empty' });
  expect(await answerOf(chart.travel.go('2026-03-09'))).toBe(false);
});

test('a chart that is destroyed, another call and another symbol end the wait', async () => {
  const chart = charted(stock, '30m');
  chart.tell(LOADING);
  const first = chart.travel.go('2026-03-09');
  const second = chart.travel.go('2026-03-10');
  expect([await answerOf(first), await answerOf(second)]).toEqual([false, 'none']);
  chart.tell({ symbol: 'B' });
  expect(await answerOf(second)).toBe(false);
  const third = chart.travel.go('2026-03-10');
  chart.travel.end();
  expect(await answerOf(third)).toBe(false);
  // Also while older bars are on their way.
  const loading = charted(stock, '30m');
  loading.loading = new Promise(() => {});
  const fourth = loading.travel.go('2026-03-09');
  expect(await answerOf(fourth)).toBe('none');
  loading.travel.end();
  expect(await answerOf(fourth)).toBe(false);
});
