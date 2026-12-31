import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { marketFeed, MARKETS, searchMarkets, type Market } from '../../../examples/made-up-markets.ts';
import { checkBars } from '../../../src/data/bars.ts';
import { toZoned } from '../../../src/scale/time-zone.ts';
import type { Bar, Datafeed, Interval, LiveHandlers } from '../../../src/types.ts';

const DAY = 86_400_000;
const signal = new AbortController().signal;
const NOW = Date.UTC(2026, 2, 13, 19, 30);
const marketOf = (symbol: string) => MARKETS.find((each) => each.symbol === symbol)!;

async function barsOf(feed: Datafeed, symbol: string, interval: Interval, limit = 5000): Promise<readonly Bar[]> {
  return feed.getBars({ symbol: await feed.resolveSymbol(symbol, signal), interval, limit }, signal);
}
/** 'YYYY-MM-DD HH:MM' on the clock of the exchange. */
const clock = (time: number, { timezone }: Market) =>
  new Date(toZoned(time, timezone)).toISOString().slice(0, 16).replace('T', ' ');
const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const weekday = (time: number) => new Date(time).getUTCDay();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test.each(MARKETS)(
  '$symbol: a day closes at the price of its last hour and minute, and a week at that of its last day',
  async (market) => {
    const feed = marketFeed(MARKETS);
    const [weeks, days, hours, fives, minutes] = await Promise.all(
      (['1W', '1D', '1h', '5m', '1m'] as const).map((each) => barsOf(feed, market.symbol, each)),
    );
    const within = (bars: readonly Bar[], date: string) =>
      bars.filter(({ time }) => clock(time, market).startsWith(date));
    const range = (bars: readonly Bar[]) => [
      bars[0]!.open,
      Math.max(...bars.map(({ high }) => high)),
      Math.min(...bars.map(({ low }) => low)),
      bars.at(-1)!.close,
    ];
    const compared = days!.slice(-60);
    for (const { time, open, high, low, close } of compared) {
      expect(range(within(hours!, day(time)))).toEqual([open, high, low, close]);
    }
    for (const bars of [fives!, minutes!]) {
      expect(range(within(bars, day(compared.at(-1)!.time)))).toEqual(range(compared.slice(-1)));
    }
    for (const { time, open, high, low, close } of weeks!.slice(-10)) {
      expect(weekday(time)).toBe(1);
      expect(range(days!.filter((each) => each.time >= time && each.time < time + 7 * DAY))).toEqual([
        open,
        high,
        low,
        close,
      ]);
    }
    for (const bars of [weeks!, days!, hours!, fives!, minutes!]) {
      expect(checkBars(bars)).toBeNull();
    }
  },
);

test('BTC has bars on Saturday, ACME has none, and NIKKEI begins before New York', async () => {
  const feed = marketFeed(MARKETS);
  const [btc, acme, nikkei] = await Promise.all(
    ['BTC', 'ACME', 'NIKKEI'].map((symbol) => barsOf(feed, symbol, '1h', 500)),
  );
  const weekdays = (bars: readonly Bar[], symbol: string) =>
    [...new Set(bars.map(({ time }) => weekday(toZoned(time, marketOf(symbol).timezone))))].sort();
  expect([weekdays(btc!, 'BTC'), weekdays(acme!, 'ACME'), weekdays(nikkei!, 'NIKKEI')]).toEqual([
    [0, 1, 2, 3, 4, 5, 6],
    [1, 2, 3, 4, 5],
    [1, 2, 3, 4, 5],
  ]);
  const first = (bars: readonly Bar[], symbol: string) =>
    clock(bars.find(({ time }) => clock(time, marketOf(symbol)).startsWith('2026-03-12'))!.time, marketOf(symbol));
  expect([first(acme!, 'ACME'), first(nikkei!, 'NIKKEI')]).toEqual(['2026-03-12 09:30', '2026-03-12 09:00']);
  // Over the change of the clock in New York on 8 March too.
  expect(new Set(acme!.map(({ time }) => clock(time, marketOf('ACME')).slice(11)))).toEqual(
    new Set(['09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30']),
  );
});

test('NEW has no bar before 2 March 2026, and the others go back to more than a year', async () => {
  const feed = marketFeed(MARKETS);
  const starts = await Promise.all(MARKETS.map(async ({ symbol }) => day((await barsOf(feed, symbol, '1D'))[0]!.time)));
  expect(starts).toEqual(['2025-01-02', '2025-01-02', '2025-01-02', '2025-01-06', '2025-01-01', '2026-03-02']);
  expect(day((await barsOf(feed, 'NEW', '1W'))[0]!.time)).toBe('2026-03-02');
});

test('ACME stays between 45 and 56, and the last bar is the one that is open', async () => {
  const feed = marketFeed(MARKETS);
  const days = await barsOf(feed, 'ACME', '1D');
  expect([Math.min(...days.map(({ low }) => low)) > 45, Math.max(...days.map(({ high }) => high)) < 56]).toEqual([
    true,
    true,
  ]);
  const last = await Promise.all(
    (['1m', '5m', '1h', '1D', '1W'] as const).map(async (interval) =>
      (await barsOf(feed, 'ACME', interval, 3)).at(-1)!,
    ),
  );
  expect(last.map(({ time }) => time)).toEqual([NOW, NOW, NOW, Date.UTC(2026, 2, 13), Date.UTC(2026, 2, 9)]);
  expect(new Set(last.map(({ close }) => close))).toEqual(new Set([marketOf('ACME').priceAt(NOW)]));
});

test('the same call gives the same bars, and pages fit to each other', async () => {
  const feed = marketFeed(MARKETS);
  const whole = await barsOf(feed, 'ACME', '5m', 400);
  expect(await barsOf(marketFeed(MARKETS), 'ACME', '5m', 400)).toEqual(whole);
  const symbol = await feed.resolveSymbol('ACME', signal);
  const older = await feed.getBars({ symbol, interval: '5m', before: whole[250]!.time, limit: 250 }, signal);
  expect(older).toEqual(whole.slice(0, 250));
  const first = (await barsOf(feed, 'ACME', '1D'))[0]!;
  expect(await feed.getBars({ symbol, interval: '1D', before: first.time, limit: 10 }, signal)).toEqual([]);
  await expect(async () => feed.resolveSymbol('NOPE', signal)).rejects.toThrow('There are no made-up prices of NOPE');
});

test('a page that takes its time, and one that nobody waits for any more', async () => {
  const feed = marketFeed(MARKETS, { delay: 400 });
  const pages: (readonly Bar[])[] = [];
  void barsOf(feed, 'ACME', '1D', 5).then((bars) => pages.push(bars));
  await vi.advanceTimersByTimeAsync(399);
  expect(pages).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(pages[0]).toHaveLength(5);
  const symbol = await feed.resolveSymbol('ACME', signal);
  const gone = new AbortController();
  const page = feed.getBars({ symbol, interval: '1D', limit: 5 }, gone.signal);
  gone.abort(new Error('gone'));
  await expect(page).rejects.toThrow('gone');
});

describe('live', () => {
  async function listen(feed: Datafeed, symbol: string, interval: Interval) {
    const heard: (Bar | string)[] = [];
    const handlers: LiveHandlers = {
      onBar: (bar) => heard.push(bar),
      onDisconnect: () => heard.push('cut'),
      onReconnect: () => heard.push('healed'),
    };
    return { heard, end: feed.subscribeBars({ symbol: await feed.resolveSymbol(symbol, signal), interval }, handlers) };
  }
  const bars = (heard: readonly (Bar | string)[]) => heard.filter((each) => typeof each !== 'string');

  test('each price moves the clock by 5 s: the last bar changes, the next one begins, and a closed market is silent', async () => {
    const feed = marketFeed(MARKETS, { tick: 10 });
    const [minutes, days] = [await listen(feed, 'BTC', '1m'), await listen(feed, 'ACME', '1D')];
    await vi.advanceTimersByTimeAsync(12 * 10);
    expect([...new Set(bars(minutes.heard).map(({ time }) => time))]).toEqual([NOW, NOW + 60_000]);
    // What it has closed at is what the next page says.
    const page = await barsOf(feed, 'BTC', '1m', 2);
    expect(
      bars(minutes.heard)
        .filter(({ time }) => time === NOW)
        .at(-1),
    ).toEqual(page[0]);
    expect(bars(minutes.heard).at(-1)).toEqual(page[1]);
    expect(new Set(bars(days.heard).map(({ time }) => time))).toEqual(new Set([Date.UTC(2026, 2, 13)]));
    // Until 16:00 in New York, and then on.
    await vi.advanceTimersByTimeAsync(360 * 10);
    const count = days.heard.length;
    expect(bars(days.heard).at(-1)!.close).toBe(marketOf('ACME').priceAt(NOW + 30 * 60_000));
    await vi.advanceTimersByTimeAsync(100 * 10);
    expect(days.heard).toHaveLength(count);
    minutes.end();
    days.end();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('without `tick` there are no prices', async () => {
    const { heard } = await listen(marketFeed(MARKETS), 'BTC', '1m');
    expect([vi.getTimerCount(), heard]).toEqual([0, []]);
  });

  test('a connection that is cut costs only its symbol, also for who comes later, and heals', async () => {
    const feed = marketFeed(MARKETS, { tick: 10 });
    const [spx, btc] = [await listen(feed, 'SPX', '1m'), await listen(feed, 'BTC', '1m')];
    feed.cut('SPX');
    const late = await listen(feed, 'SPX', '1D');
    await vi.advanceTimersByTimeAsync(30);
    expect([spx.heard, late.heard, btc.heard.length > 0]).toEqual([['cut'], ['cut'], true]);
    feed.heal('SPX');
    feed.heal('BTC');
    await vi.advanceTimersByTimeAsync(30);
    expect(spx.heard.slice(0, 2)).toEqual(['cut', 'healed']);
    expect(bars(spx.heard).length).toBeGreaterThan(0);
    expect(btc.heard).not.toContain('healed');
    for (const { end } of [spx, btc, late]) {
      end();
    }
  });
});

test('the search looks at symbol and name', async () => {
  const search = searchMarkets(MARKETS);
  const found = async (text: string) => (await search(text, signal)).map(({ symbol }) => symbol);
  expect([await found('ikk'), await found('index'), await found('xyz')]).toEqual([
    ['NIKKEI'],
    ['SPX', 'NDX', 'NIKKEI'],
    [],
  ]);
  expect(await search('btc', signal)).toEqual([{ symbol: 'BTC', description: 'Bitcoin', exchange: 'Crypto' }]);
});
