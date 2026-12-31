import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fromTradingViewDatafeed } from '../../../src/tradingview.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { at, DAY, holes, M, market, openChart, START, symbol } from '../../helpers/adapter-chart.ts';
import { bar } from '../../helpers/bars.ts';
import { flush, live, stale, tick } from '../../helpers/loader-setup.ts';
import { SimulatedForeignDatafeed, type Reply } from '../../helpers/simulated-foreign-datafeed.ts';

// What a TradingView-style datafeed cannot say, or only with its reset callback.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each(['1D', '1W'] as const)('%s: a reset after a split leaves no bar at the old price', async (interval) => {
  const daily = (price: number) => Array.from({ length: 901 }, (_, i) => bar(START + i * DAY, price));
  vi.setSystemTime(START + 900 * DAY);
  const feed = new SimulatedForeignDatafeed(daily(200), symbol);
  const { loader, state, errors } = await openChart(feed, interval);
  expect(loader.bars.length).toBeGreaterThan(100);
  feed.tick(feed.past.at(-1)!);
  feed.past.splice(0, Infinity, ...daily(100));
  feed.outage([]);
  await flush();
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.filter(({ close }) => close === 200)).toEqual([]);
});

const both = [
  ['1m', 1],
  ['15m', 15],
] as [Interval, number][];

test.each(both)('%s: a polling datafeed goes on after two hours of sleep', async (interval, step) => {
  const feed = market(3001);
  const { loader, minutes, state, errors } = await openChart(feed, interval);
  /** The last bar, and before it the final state of the one before when a new one has started. */
  let last = -Infinity;
  const poll = async () => {
    const now = Math.floor((Date.now() - START) / M);
    if (now > last && last > -Infinity) {
      feed.tick(at(now - 1));
    }
    feed.tick(at((last = now)));
    await tick(10);
  };
  for (let i = 0; i < 12; i++) {
    await poll();
  }
  vi.setSystemTime(Date.now() + 120 * M); // timers stood still
  const now = Math.floor((Date.now() - START) / M);
  for (let i = last + 1; i <= now; i++) {
    feed.past.push(at(i)); // the market did not
  }
  for (let i = 0; i < 120; i++) {
    await poll();
  }
  expect([state(), errors]).toEqual([live, []]);
  expect(holes(minutes(), step)).toEqual([]);
  expect(loader.bars.slice(0, -1).filter(({ volume }) => volume !== step)).toEqual([]);
});

test.each(['1D', '1W'] as const)('%s: a night of sleep, and the next daily bar follows directly', async (interval) => {
  const tuesday = START + 701 * DAY;
  vi.setSystemTime(tuesday + 840 * M);
  const days = Array.from({ length: 702 }, (_, i) => bar(START + i * DAY, 100));
  const feed = new SimulatedForeignDatafeed(days, symbol);
  const { loader, state } = await openChart(feed, interval);
  feed.tick(bar(tuesday, 100));
  vi.setSystemTime(tuesday + DAY + 600 * M);
  feed.past.splice(-1, 1, { ...bar(tuesday, 150), high: 160 });
  feed.tick(bar(tuesday + DAY, 150));
  await flush();
  expect(loader.bars.at(interval === '1D' ? -2 : -1)).toMatchObject({ high: 160, close: 150 });
  expect(state()).toEqual(live);
});

test('a short sleep inside one built bar', async () => {
  const feed = market(3000);
  const { loader, state } = await openChart(feed, '15m');
  feed.tick(at(3000));
  await tick(300);
  for (let i = 3001; i < 3005; i++) {
    feed.past.push(at(i, 200));
  }
  feed.tick(at(3005));
  await flush();
  expect(loader.bars.at(-1)).toMatchObject({ high: 200, volume: 6 });
  expect(state()).toEqual(live);
});

test('a sleep while a built interval waits for its page: that page is too old', async () => {
  const feed = market(3000);
  const { loader, state } = await openChart(feed, '15m');
  const replies: Reply[] = [];
  feed.reply = (reply) => replies.push(reply);
  feed.tick(at(3001)); // newer than the page, so it asks for another one
  await tick(50);
  for (let i = 3002; i < 3005; i++) {
    feed.past.push(at(i, 200));
  }
  feed.reply = ({ answer }) => answer();
  feed.tick(at(3005));
  replies[0]!.answer(true);
  await flush();
  expect(loader.bars.at(-1)).toMatchObject({ high: 200, volume: 6 });
  expect(state()).toEqual(live);
});

test.each(both)('%s: a history that lags behind the live bars', async (interval, step) => {
  const feed = market(3000);
  const { loader, minutes, state, errors } = await openChart(feed, interval);
  const { getBars } = feed;
  /** Its cache is so many minutes old. */
  const lag = (by: number) => {
    feed.getBars = (...args) => {
      const [, , { from, to }, onResult] = args;
      if (!by) {
        return getBars.apply(feed, args);
      }
      const end = Math.min(to * 1000, feed.past.at(-1)!.time - (by - 1) * M);
      onResult(
        feed.past.filter(({ time }) => time >= from * 1000 && time < end),
        { noData: false },
      );
    };
  };
  lag(3);
  for (let i = 3001; i < 3007; i++) {
    feed.past.push(at(i, 100 + i));
  }
  vi.setSystemTime(START + 3007 * M);
  feed.tick(at(3007));
  await tick(1.5);
  expect(state()).toEqual(stale);
  lag(0);
  await tick(60);
  expect([state(), errors]).toEqual([live, []]);
  expect(holes(minutes(), step)).toEqual([]);
  expect(loader.bars.at(-1)!.volume).toBe(step === 1 ? 1 : 8);
});

/** The history answers with these bars until the next call, which makes it fresh again. */
function cached(feed: ReturnType<typeof market>, bars: readonly Bar[]) {
  const { getBars } = feed;
  feed.getBars = (_symbol, _resolution, { from, to }, onResult) =>
    onResult(
      bars.filter(({ time }) => time >= from * 1000 && time < to * 1000),
      { noData: false },
    );
  return () => void (feed.getBars = getBars);
}

test.each(both)(
  '%s: the first live bar after a repair without any is checked: its page came from a cache',
  async (interval, step) => {
    const feed = market(3002);
    const { loader, state, errors } = await openChart(feed, interval);
    feed.tick(at(3002));
    await tick(20);
    const refresh = cached(feed, feed.past.slice());
    feed.past.splice(-1, 1, { ...at(3002), high: 200, volume: 50 }); // the end of that minute
    feed.outage([]);
    await tick(5);
    refresh();
    await tick(20);
    feed.tick(at(3003));
    await tick(60);
    expect([state(), errors]).toEqual([live, []]);
    expect(loader.bars.at(step === 1 ? -2 : -1)).toMatchObject({ high: 200, volume: step === 1 ? 50 : 53 });
  },
);

test.each(both)('%s: a live bar is newer than the same one of a page from a cache', async (interval, step) => {
  const feed = market(3001);
  const { loader, state, errors } = await openChart(feed, interval);
  await tick(60);
  const refresh = cached(feed, [...feed.past, at(3002)]); // the first trade of that minute
  feed.tick({ ...at(3002), high: 200, volume: 50 }); // the last one, and the first live bar: it asks for a repair
  await tick(2);
  refresh();
  feed.tick(at(3003));
  await tick(60);
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.at(step === 1 ? -2 : -1)).toMatchObject({ high: 200, volume: step === 1 ? 50 : 53 });
});

/** The history never has the open bar, and gets a closed one so many seconds after its end. */
function closedOnly(feed: ReturnType<typeof market>, delay = 0) {
  const { getBars } = feed;
  feed.getBars = (...args) => {
    const open = Math.floor((Date.now() - delay * 1000) / M) * M;
    args[2] = { ...args[2], to: Math.min(args[2].to, open / 1000) };
    getBars.apply(feed, args);
  };
}

test.each(both)(
  '%s: a quiet market and a history of closed bars only: a trade waits just the first time, and after a reset',
  async (interval) => {
    const feed = market(3000);
    closedOnly(feed);
    const { loader, state, errors } = await openChart(feed, interval);
    const seconds: number[] = []; // until each trade is shown
    const trade = async (minute: number, reset = false) => {
      await tick((START + (minute + 0.5) * M - Date.now()) / 1000);
      if (reset) {
        feed.outage([]);
      }
      feed.tick(at(minute, minute));
      await flush();
      let waited = 0;
      for (; loader.bars.at(-1)!.close !== minute; waited++) {
        await tick(1);
      }
      seconds.push(waited);
      expect(state()).toEqual(live);
    };
    for (const minute of [3003, 3006, 3009]) {
      await trade(minute);
    }
    await trade(3012, true);
    await trade(3015);
    await tick(90);
    feed.outage([]);
    for (const minute of [3018, 3021]) {
      await trade(minute);
    }
    expect(seconds).toEqual([7, 0, 0, 7, 0, 7, 0]);
    // Of a minute without a trade the chart cannot know. It says so where it has waited, and not with each trade.
    expect(errors.map(({ message }) => message.includes('may be missing'))).toEqual(
      interval === '1m' ? [true, true, true] : [],
    );
  },
);

test.each([true, false])(
  'the first trade of a new built bar after a repair needs no request, open bars in the history: %s',
  async (open) => {
    const feed = market(3000);
    if (!open) {
      closedOnly(feed);
    }
    const { loader, state, errors } = await openChart(feed, '15m');
    const getBars = vi.spyOn(feed, 'getBars');
    const trade = async (minute: number, close: number) => {
      await tick((START + minute * M - Date.now()) / 1000);
      getBars.mockClear();
      feed.tick(at(Math.floor(minute), close));
      await flush();
    };
    await trade(3003.5, 101);
    await tick(7);
    for (const [pause, next] of [
      [3014.5, 3015.05],
      [3029.5, 3030.05],
    ] as const) {
      await trade(pause, 102);
      expect(getBars).toHaveBeenCalled();
      await trade(next, 103);
      expect([loader.bars.at(-1)!.close, state(), getBars.mock.calls.length]).toEqual([103, live, 0]);
    }
    expect(errors).toEqual([]);
  },
);

test('a new listing: its first trades are shown at once, also when the second one is in a new built bar', async () => {
  const feed = market(3000);
  feed.past.splice(0);
  closedOnly(feed);
  const { loader, state, errors } = await openChart(feed, '15m');
  for (const [minute, second] of [
    [3014, 5],
    [3015, 2],
  ] as const) {
    await tick((START + minute * M + second * 1000 - Date.now()) / 1000);
    feed.tick(at(minute, minute));
    await flush();
    expect([loader.bars.at(-1)!.close, state()]).toEqual([minute, live]);
  }
  expect(errors).toEqual([]);
});

test('a chart opened just before a new built bar in an active market', async () => {
  const feed = market(3014);
  closedOnly(feed);
  await tick(58);
  const { state, errors } = await openChart(feed, '15m');
  let seconds = 0; // not live
  for (let second = 59; second < 180; second++) {
    await tick(1);
    feed.tick(at(3014 + Math.floor(second / 60), 100 + second));
    await flush();
    if (JSON.stringify(state()) !== JSON.stringify(live)) {
      seconds++;
    }
  }
  expect(seconds).toBeLessThanOrEqual(7);
  expect(errors).toEqual([]);
});

test.each([
  ['1m', 2, 1, 0],
  ['1m', 5, 3, 0],
  ['1m', 5, 3, 15],
  ['15m', 2, 1, 0],
  ['15m', 5, 3, 0],
  ['15m', 5, 3, 15],
] as const)(
  '%s: closed bars come %i s late, the stream is back %i s after a new one, a clock %i s fast',
  async (interval, late, second, fast) => {
    const feed = market(3000, -fast * 1000);
    closedOnly(feed, late + fast);
    const { loader, minutes, state, errors } = await openChart(feed, interval);
    /** An active market, from one second to another. */
    const run = async (from: number, to: number) => {
      for (let now = from; now < to; now += 5) {
        await tick((START + (now + fast) * 1000 - Date.now()) / 1000);
        feed.tick(at(Math.floor(now / 60)));
      }
      await flush();
    };
    await run(3000.5 * 60, 3010 * 60); // the chart knows now that this history never has the open bar
    for (let i = 3010; i < 3075; i++) {
      feed.past.push(at(i));
    }
    vi.setSystemTime(START + 3075 * M + (second + fast) * 1000); // slept
    await run(3075 * 60 + second, 3083 * 60);
    const step = interval === '1m' ? 1 : 15;
    expect([state(), errors]).toEqual([live, []]);
    expect(holes(minutes(), step)).toEqual([]);
    expect(loader.bars.slice(0, -1).filter(({ volume }) => volume !== step)).toEqual([]);
  },
);

test('a history of closed bars only: a built interval gets live after 1, 2 and 4 s', async () => {
  const feed = market(3001);
  feed.past.splice(-1);
  const { getBars } = feed;
  let requests = 0;
  feed.getBars = (...args) => {
    requests++;
    args[2] = { ...args[2], to: Math.min(args[2].to, at(3001).time / 1000) };
    getBars.apply(feed, args);
  };
  const { loader, state, errors } = await openChart(feed, '15m');
  requests = 0;
  feed.tick(at(3001, 105));
  await tick(6.999);
  expect(state()).toEqual(stale);
  await tick(0.001);
  expect([state(), errors]).toEqual([live, []]);
  expect(loader.bars.at(-1)).toMatchObject({ close: 105, volume: 2 });
  await tick(60);
  expect(requests).toBeLessThanOrEqual(8); // each of the four pages ends early, so its rest is asked for too
});

test.each(both)(
  '%s: a last bar from the future does not get live with a reset, while only older ones come',
  async (interval) => {
    const feed = market(3000);
    const { loader, state, errors } = await openChart(feed, interval);
    feed.tick(at(3000));
    for (const { onTick } of feed.listeners.values()) {
      onTick(at(3060, 7));
    }
    feed.outage([]);
    feed.tick(at(3000, 101));
    await tick(20);
    feed.tick(at(3000, 102));
    await tick(20);
    expect(state()).toEqual(stale);
    expect(errors.map(({ message }) => message)).toContainEqual(expect.stringMatching(/stale|ends too early/));
    for (let i = 3001; i <= 3060; i++) {
      feed.past.push(at(i));
    }
    vi.setSystemTime(START + 3060 * M);
    feed.tick(at(3060, 103));
    await tick(40);
    expect([state(), loader.bars.at(-1)!.close]).toEqual([live, 103]);
  },
);

test.each([
  ['1m', false],
  ['1m', true],
  ['15m', false],
  ['15m', true],
] as const)(
  '%s: the same with a trade every 20 s, the last bar was the first live one: %s',
  async (interval, first) => {
    const feed = market(3000);
    const { loader, state } = await openChart(feed, interval);
    if (!first) {
      feed.tick(at(3000));
    }
    for (const { onTick } of feed.listeners.values()) {
      onTick(at(3060, 7));
    }
    await tick(7);
    for (let i = 0; i < 3; i++) {
      feed.tick(at(3000, 101 + i));
    }
    expect(state()).toEqual(stale);
    feed.outage([]);
    for (let second = 1; second <= 120; second++) {
      await tick(1);
      if (second % 20 === 0) {
        feed.tick(at(3000, 101 + (second % 3)));
      }
      expect([state(), loader.bars.at(-1)!.close]).toEqual([stale, 7]);
    }
  },
);

test.each(both)(
  '%s: a history of closed bars only, and then a page from a cache that lacks two loaded bars: stale',
  async (interval) => {
    const feed = market(3000);
    closedOnly(feed);
    const { state, errors } = await openChart(feed, interval);
    for (const minute of [3001, 3002]) {
      await tick((START + minute * M - Date.now()) / 1000);
      if (minute === 3001) {
        feed.outage([]);
      }
      feed.tick(at(minute));
      await tick(20); // for 3001 the page has the bars up to 3000
    }
    cached(feed, feed.past.slice(0, -2));
    feed.outage([]);
    feed.tick(at(3002));
    await tick(30);
    expect([state(), errors.at(-1)?.message]).toEqual([stale, expect.stringContaining('stale')]);
  },
);

/** Days up to and including so many after START, a Monday, seen at 14:00. The history gets each one `late` days after it opens. */
async function daily(day: number, late: number, interval: Interval, foreign = symbol) {
  vi.setSystemTime(START + day * DAY + 840 * M);
  const days = Array.from({ length: day + 1 }, (_, i) => ({ ...bar(START + i * DAY, 100), volume: 1 }));
  const feed = new SimulatedForeignDatafeed(days, foreign);
  const { getBars } = feed;
  feed.getBars = (...args) => {
    args[2] = {
      ...args[2],
      to: Math.min(args[2].to, (Math.floor((Date.now() - START) / DAY - late) + 1) * (DAY / 1000) + START / 1000),
    };
    getBars.apply(feed, args);
  };
  const datafeed = fromTradingViewDatafeed(feed, { builtIntervals: true });
  const info = await datafeed.resolveSymbol('X', new AbortController().signal);
  const open = () => openChart(feed, interval, datafeed, info);
  const chart = await open();
  /** The day `at` its hour, trade by trade for 100 s. Returns the seconds without a live price. */
  const trade = async (at: number, hour: number, price: number) => {
    const start = START + at * DAY + hour * 60 * M;
    if (start > Date.now()) {
      vi.setSystemTime(start); // slept
    }
    let waited = 0;
    for (let i = 0; i < 100; i++) {
      feed.tick({ ...bar(START + at * DAY, price + i), volume: 1 });
      await tick(1);
      if (chart.loader.bars.at(-1)!.close !== price + i) {
        waited++;
      } else {
        expect(chart.state()).toEqual(live);
      }
    }
    return waited;
  };
  return { ...chart, feed, trade, open };
}
/** How often the integrator heard of it: the adapter has no other way than the console for the bars that it builds. */
const heard = (errors: readonly unknown[]) => errors.length + vi.mocked(console.warn).mock.calls.length;

test.each([
  ['1D', 701],
  ['1W', 701], // a Tuesday
  ['1W', 700], // the first day of the week
] as const)(
  '%s, day %i: a history of closed days only and a reset: live again with the next trade',
  async (interval, day) => {
    const { loader, state, errors, feed, trade } = await daily(day, 1, interval);
    await trade(day, 14, 200);
    feed.outage([]);
    await tick(6.999);
    expect([state(), heard(errors)]).toEqual([stale, 0]);
    await tick(3600); // the market may have closed at another price
    expect([state(), loader.bars.at(-1)!.close]).toEqual([stale, 299]);
    // On the first day of a week the history has none of its days yet, so the built bar waits for one again.
    expect(await trade(day, 14, 300)).toBe(day === 700 ? 6 : 0);
    expect(loader.bars.at(-1)).toMatchObject({ close: 399, volume: interval === '1D' ? 1 : day - 699 });
    feed.outage([]);
    expect(await trade(day, 14, 400)).toBeLessThanOrEqual(7);
    expect(state()).toEqual(live);
    expect(heard(errors)).toBe(interval === '1D' ? 2 : 1); // the console says each thing once
  },
);

test.each(['1D', '1W'] as const)(
  '%s: a history that gets a day at noon of the next one: a price every morning',
  async (interval) => {
    const { loader, state, errors, feed, trade } = await daily(700, 1.5, interval);
    const prices = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000];
    const step = interval === '1D' ? 1 : 7;
    const gaps = () =>
      holes(
        loader.bars.map(({ time }) => (time - START) / DAY),
        step,
      );
    for (const [i, price] of prices.entries()) {
      expect(await trade(700 + i, 9, price)).toBeLessThanOrEqual(7);
      for (const hour of [10, 11]) {
        feed.outage([]);
        await tick(20); // no trade while the page is asked for again
        expect(await trade(700 + i, hour, price)).toBeLessThanOrEqual(7);
        expect(gaps()).toEqual([]);
      }
      expect(await trade(700 + i, 15, price)).toBeLessThanOrEqual(7);
    }
    expect([state(), loader.bars.at(-1)!.close]).toEqual([live, 8099]);
    expect(gaps()).toEqual([]);
    expect(loader.bars.slice(0, -1).filter(({ volume }) => volume !== step)).toEqual([]);
    expect(heard(errors)).toBeLessThanOrEqual(3 * prices.length);
    expect(feed.running).toBe(0);
  },
);

test('1W: such a history, two charts of one symbol object: a reset in the morning stops neither price', async () => {
  const { feed, trade, open } = await daily(701, 1.5, '1W');
  const other = await open();
  await trade(701, 15, 1000);
  await trade(702, 9, 2000);
  feed.outage([]);
  expect(await trade(702, 10, 3000)).toBeLessThanOrEqual(7);
  expect([other.state(), other.loader.bars.at(-1)!.close]).toEqual([live, 3099]);
});

test('a chart that is removed while it waits for a newer page leaves no timer behind', async () => {
  const feed = market(3000);
  const { loader } = await openChart(feed, '15m');
  feed.getBars = (_symbol, _resolution, _period, onResult) => onResult(feed.past.slice(-30, -1), { noData: false });
  feed.tick(at(3003));
  await flush();
  expect(vi.getTimerCount()).toBe(2); // the wait, and the time limit of the whole page
  loader.destroy();
  await flush();
  expect(vi.getTimerCount()).toBe(0);
});

test('a correction that changes only the volume of an earlier small bar counts', async () => {
  const feed = market(3000);
  const { loader, state } = await openChart(feed, '15m');
  feed.tick({ ...at(3000), volume: 5 });
  feed.tick({ ...at(3001), volume: 5 });
  feed.tick({ ...at(3000), volume: 9 }); // a late trade at an old price
  feed.tick({ ...at(3002), volume: 5 });
  expect(state()).toEqual(live);
  expect(loader.bars.at(-1)!.volume).toBe(19);
});

test('small bars of a closed bar never get between the built ones, and still count', async () => {
  const feed = market(3000);
  const { minutes, state, errors } = await openChart(feed, '15m');
  for (let i = 3000; i < 3032; i++) {
    feed.tick(at(i));
  }
  for (const late of [3029, 3020, 3015]) {
    feed.tick(at(late, 100)); // also one with the time of a built bar
  }
  expect(holes(minutes(), 15)).toEqual([]);
  expect(state()).toEqual(live);
  for (const late of [3029, 3020, 3015]) {
    feed.tick(at(late, 130));
  }
  expect(holes(minutes(), 15)).toEqual([]);
  expect(state()).toEqual(stale);
  expect(errors.map(({ code }) => code)).toEqual(['invalid-data']);
});

test('a market that stands still: small bars that give no new price count also when they are all alike', async () => {
  const feed = market(3000);
  const { state } = await openChart(feed, '15m');
  for (let i = 3000; i < 3016; i++) {
    feed.tick(at(i));
  }
  feed.tick(at(3040, 7)); // from the future
  for (let i = 3016; i < 3022; i++) {
    feed.tick(at(i));
  }
  expect(state()).toEqual(stale);
});
