// The part of the alerts that watches the prices, without a chart around it.
import { vi } from 'vitest';
import { Here } from '../../src/alerts/here.ts';
import { readAlert } from '../../src/alerts/read.ts';
import type { ChartData } from '../../src/alerts/seat.ts';
import type { Alert, AlertList, AlertRow, AlertsHere } from '../../src/alerts/types.ts';
import type { Bar, ChartState, LiveHandlers } from '../../src/types.ts';
import { bar, NOW } from './alerts-chart.ts';
import { FakeClock } from './fake-clock.ts';
import { alertAt, settle } from './some-alerts.ts';

/** An alert of now, on a bar that is loaded. */
export const row = (price: number, more: Partial<AlertRow> = {}) =>
  alertAt(price, { rev: 1, bar: { time: bar(-1, 0).time, interval: '1m', open: 99 }, ...more });

/** Only the part that watches, with a chart that a test makes: `show` is what a new picture does. */
export function watcher(...rows: AlertRow[]) {
  const clock = new FakeClock();
  const errors: string[] = [];
  const told: Alert[] = [];
  const makeFeed = () => {
    const made = {
      handlers: [] as LiveHandlers[],
      ended: 0,
      isDown: false,
      past: async (): Promise<readonly Bar[]> => [],
    };
    const datafeed = {
      resolveSymbol: async (symbol: string) => ({ id: symbol.toUpperCase() }),
      getBars: async ({ before }: { before?: number }) => (before === undefined ? [] : made.past()),
      subscribeBars(_: unknown, each: LiveHandlers) {
        if (made.isDown) {
          throw new Error('one stream only');
        }
        made.handlers.push(each);
        return () => void made.ended++;
      },
    };
    return Object.assign(made, { datafeed });
  };
  const page = { hidden: false, watch: () => () => {} };
  const now = {
    feed: makeFeed(),
    symbol: 'aapl',
    id: 'AAPL',
    interval: '1m',
    bars: [bar(-2, 99), bar(-1, 99), bar(0, 99)],
  };
  const list = {
    alerts: rows.map(readAlert) as readonly Alert[],
    begin: () => 1,
    read: vi.fn<() => void>(),
    take: (raw: unknown) => ((list.alerts = (raw as AlertList).alerts.map(readAlert)), true),
  };
  const store = vi.fn<AlertsHere['fire']>(async (item, fired) => ({
    alerts: list.alerts.map((each) => (each.id === item.id ? { ...each, fired } : each)),
  }));
  const changed = vi.fn<() => void>();
  const here = new Here({
    list,
    clock,
    page,
    changed,
    source: { onlyHere: true, fire: store } as never,
    chart: {
      datafeed: () => now.feed.datafeed as never,
      scope: () => new AbortController(),
      reportError: (error) => void errors.push((error as Error).message),
    },
    wall: () => NOW + clock.now(),
    fired: (item) => void told.push(item),
  });
  const show = async (changes: Partial<typeof now> = {}) => {
    Object.assign(now, changes);
    const { symbol, id, interval, bars } = now;
    const state = { symbol, info: { id }, interval, live: true } as unknown as ChartState;
    const data = {
      symbol: { id, tickSize: 0.01, timezone: 'UTC', intervals: ['1m', '1D'] },
      interval,
      complete: false,
      waited: 0,
      bars,
    } as unknown as ChartData;
    const standing = here.stand(
      list.alerts.filter((each) => each.symbolId === id && !each.fired && !each.paused),
      state,
      data,
    );
    clock.advance(0);
    await settle();
    return standing.map((each) => each.id);
  };
  const send = async (...bars: Bar[]) => {
    for (const each of bars) {
      now.feed.handlers.at(-1)!.onBar(each);
    }
    await settle();
  };
  const reasons = () => list.alerts.map((each) => here.reasonOf(each));
  return { here, now, list, store, clock, errors, told, page, changed, makeFeed, show, send, reasons };
}
