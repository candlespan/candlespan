import { buildFeed } from '../../src/building/built-feed.ts';
import { parseSession } from '../../src/tradingview/session.ts';
import { warnOnce } from '../../src/building/warn-once.ts';
import type { Bar, Datafeed, Interval } from '../../src/types.ts';
import { bar } from './bars.ts';
import { FakeDatafeed } from './fake-datafeed.ts';

export const TEN = Date.UTC(2026, 0, 7, 10);
/** A small bar that opens so many minutes after 10:00. */
export const at = (minute: number, close = 10) => bar(TEN + minute * 60_000, close);
/** 10:00 up to and including the minute. */
export const upTo = (minute: number) => Array.from({ length: minute + 1 }, (_, i) => at(i));
export const built = (minute: number, open: number, high: number, low: number, close: number): Bar => ({
  time: TEN + minute * 60_000,
  open,
  high,
  low,
  close,
});

export function setup(session = '24x7') {
  const feed = new FakeDatafeed();
  const datafeed = buildFeed(feed, '1m', parseSession(session, undefined, 'Etc/UTC'), warnOnce());
  /** Like a chart: its own symbol object, history first, then a subscription. */
  const chart = async (page: Bar[], interval: Interval = '15m') => {
    const symbol = { ...feed.info };
    const calls: (string | Bar)[] = [];
    const load = (next: FakeDatafeed['pages'][number], signal = new AbortController().signal, before?: number) => {
      feed.pages.push(next);
      return datafeed.getBars({ symbol, interval, limit: 1000, before }, signal);
    };
    const handlers: Parameters<Datafeed['subscribeBars']>[1] = {
      onBar: (b) => void calls.push(b),
      onDisconnect: () => void calls.push('disconnect'),
      onReconnect: () => void calls.push('reconnect'),
    };
    const subscribe = () => datafeed.subscribeBars({ symbol, interval }, handlers);
    await load(page);
    const unsubscribe = subscribe();
    const source = feed.handlers.at(-1)!;
    const take = () => calls.splice(0);
    return { feed, load, subscribe, unsubscribe, source, handlers, take };
  };
  return { feed, chart };
}

/** What a chart is told so that it asks for a repair. */
export const ASKED = ['disconnect', 'reconnect'];
