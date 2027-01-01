import { expect, test, vi } from 'vitest';
import { crosses } from '../../../src/alerts/crossing.ts';
import { streamOf, type Seen, type Stream } from '../../../src/alerts/stream.ts';
import type { Alert, Crossing } from '../../../src/alerts/types.ts';
import type { Bar, LiveHandlers, SymbolInfo } from '../../../src/types.ts';
import { settle } from '../../helpers/some-alerts.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const MINUTE = 60_000;
/** A bar of a minute, flat if it has only one price. */
const bar = (minute: number, close: number, open = close): Bar => ({
  time: minute * MINUTE,
  open,
  high: Math.max(open, close),
  low: Math.min(open, close),
  close,
});

/** One symbol with an alert at 100. */
async function setup({
  when = 'reaches' as Crossing,
  first = null as Seen | null,
  resolve = async () => 'AAPL',
  subscribed = (_: Stream) => {},
  end = undefined as unknown,
} = {}) {
  const clock = new FakeClock();
  const page = {
    hidden: false,
    listener: () => {},
    watch: (listener: () => void) => ((page.listener = listener), () => void (page.listener = () => {})),
  };
  const fires: { time: number; price: number }[] = [];
  const errors: string[] = [];
  const feed = {
    history: [] as Bar[],
    handlers: [] as LiveHandlers[],
    ended: 0,
    isDown: false,
    isSilent: false,
    asked: [] as unknown[],
  };
  const changed = vi.fn<() => void>();
  /** Of each request for the symbol or for bars. */
  const signals: AbortSignal[] = [];
  let found: unknown;
  /** What the clock on the wall is ahead: a device that sleeps runs no timer. */
  let ahead = 1_000_000;
  const alert = { id: 'a' } as Alert;
  const stream: Stream = streamOf({
    datafeed: {
      resolveSymbol: async (_, signal) =>
        (
          signals.push(signal),
          (found = { id: await resolve(), name: '', tickSize: 1, timezone: 'UTC', intervals: ['1m'] })
        ) as SymbolInfo,
      async getBars(request, signal) {
        signals.push(signal);
        feed.asked.push({ ...request, symbol: request.symbol === found });
        if (feed.isDown) {
          throw new Error('down');
        }
        if (feed.isSilent) {
          return new Promise<never>(() => {});
        }
        return feed.history;
      },
      subscribeBars(request, handlers) {
        feed.asked.push({ ...request, symbol: request.symbol === found });
        feed.handlers.push(handlers);
        subscribed(stream);
        return end === undefined ? () => void feed.ended++ : (end as () => void);
      },
    },
    symbol: 'aapl',
    id: 'AAPL',
    tickSize: 1,
    interval: '1m',
    clock,
    page,
    first,
    wall: () => clock.now() + ahead,
    crossed: (before, now) => (crosses(when, 100, before, now) ? [alert] : []),
    fire: (_, fired) => void fires.push(fired),
    changed,
    report: (error) => void errors.push((error as Error).message),
  });
  const pass = async (milliseconds: number) => (clock.advance(milliseconds), settle());
  await pass(0);
  const send = async (...bars: Bar[]) => {
    for (const each of bars) {
      feed.handlers.at(-1)!.onBar(each);
    }
    await settle();
  };
  const sleep = (milliseconds: number) => void (ahead += milliseconds);
  return {
    signals,
    stream,
    changed,
    clock,
    page,
    fires,
    errors,
    feed,
    pass,
    send,
    sleep,
    prices: () => fires.map(({ price }) => price),
  };
}

test('99, 101 and 99 within one frame is one crossing up and one down', async () => {
  for (const [when, prices] of [
    ['reaches', [101, 99]],
    ['up', [101]],
    ['down', [99]],
  ] as const) {
    const each = await setup({ when });
    await each.send(bar(0, 99), bar(0, 101), bar(0, 99));
    expect(each.prices()).toEqual(prices);
  }
});

test('an arrival counts, and a price that stands on the level does not', async () => {
  const both = await setup();
  await both.send(bar(0, 100), bar(0, 100), bar(1, 100));
  expect(both.prices()).toEqual([]);
  const arrives = await setup();
  await arrives.send(bar(0, 101), bar(0, 100));
  expect(arrives.prices()).toEqual([100]);
  const down = await setup({ when: 'up' });
  await down.send(bar(0, 101), bar(0, 100));
  expect(down.prices()).toEqual([]);
});

test('the first price is only a start, unless the live chart shows one already', async () => {
  const without = await setup();
  expect(without.stream.isWaiting).toBe(true);
  await without.send(bar(0, 101));
  expect([without.prices(), without.stream.isWaiting]).toEqual([[], false]);
  const quiet = await setup({ first: { time: 0, close: 99 } });
  await quiet.send(bar(0, 101));
  expect(quiet.prices()).toEqual([101]);
});

test('the record has the price that was seen, and whole milliseconds of now', async () => {
  const { send, fires } = await setup();
  await send(bar(0, 99), bar(0, 103.2, 99));
  expect(fires).toEqual([{ price: 103.2, time: 1_000_000 }]);
});

test('an older bar counts for nothing, and a wrong one ends what was seen', async () => {
  const { send, prices } = await setup();
  await send(bar(5, 99), bar(4, 101));
  expect(prices()).toEqual([]);
  await send({ ...bar(5, 99), high: NaN }, bar(5, 101));
  expect(prices()).toEqual([]);
  await send(bar(5, 99));
  expect(prices()).toEqual([99]);
  // Also one that is older than what the chart shows.
  const shown = await setup({ first: { time: 5 * MINUTE, close: 99 } });
  await shown.send(bar(4, 101));
  expect(shown.prices()).toEqual([]);
});

test('a page in the background goes on watching', async () => {
  const { page, send, pass, sleep, prices } = await setup();
  await send(bar(0, 99));
  page.hidden = true;
  page.listener();
  // A browser runs its timers once a minute.
  sleep(59_000);
  await pass(1000);
  sleep(59_000);
  await send(bar(1, 101));
  expect(prices()).toEqual([101]);
  page.hidden = false;
  sleep(30_000);
  page.listener();
  await send(bar(1, 99));
  expect(prices()).toEqual([101, 99]);
});

test('after a sleep, or a lost connection, nothing is inferred', async () => {
  const slept = await setup();
  await slept.send(bar(0, 99));
  slept.sleep(6000);
  await slept.send(bar(0, 101));
  expect([slept.prices(), slept.stream.isWaiting]).toEqual([[], false]);
  await slept.send(bar(0, 99));
  expect(slept.prices()).toEqual([99]);

  const cut = await setup();
  await cut.send(bar(0, 99));
  cut.feed.handlers[0]!.onDisconnect();
  expect(cut.stream.isWaiting).toBe(true);
  cut.feed.handlers[0]!.onReconnect();
  await cut.send(bar(0, 101));
  expect(cut.prices()).toEqual([]);
});

test('after bars that never came nothing is inferred, but a quiet market is no gap', async () => {
  for (const [history, prices] of [
    [[bar(0, 99), bar(9, 101)], [101]],
    [[bar(0, 99), bar(4, 99), bar(9, 101)], [101]],
    [[bar(0, 99), bar(4, 98), bar(9, 101)], []],
    [[bar(0, 98), bar(9, 101)], []],
    // The bar of before had another range, and what came before it is no matter.
    [[bar(-1, 50), bar(0, 99, 98), bar(9, 101)], [101]],
    // Only a float error is between them.
    [[bar(0, 99 + 1e-13), bar(4, 99 - 1e-13), bar(9, 101)], [101]],
    // It went up in between and came back.
    [[bar(0, 99), { ...bar(4, 99), high: 100 }, bar(9, 101)], []],
    // The bar of before is missing, and that proves nothing against it.
    [[bar(-1, 98), bar(9, 101)], [101]],
    // All that there is: the symbol trades rarely.
    [[bar(9, 101)], [101]],
    [Array.from({ length: 10 }, (_, i) => bar(i, i === 9 ? 101 : 99)), [101]],
    [Array.from({ length: 10 }, (_, i) => bar(i + 1, 99)), []],
  ] as const) {
    const each = await setup();
    each.feed.history = [...history];
    await each.send(bar(0, 99), bar(9, 101));
    expect(each.prices()).toEqual(prices);
  }
  const unknown = await setup();
  unknown.feed.isDown = true;
  await unknown.send(bar(0, 99), bar(9, 101));
  expect(unknown.prices()).toEqual([101]);
  // One that never answers proves as little.
  const silent = await setup();
  silent.feed.isSilent = true;
  await silent.send(bar(0, 99), bar(9, 101));
  await silent.pass(30_000);
  expect(silent.prices()).toEqual([101]);
});

test('it tries again after 15 seconds, tells of it once, and refuses another symbol under the same name', async () => {
  let id = 'other';
  const { pass, errors, feed, stream } = await setup({ resolve: async () => id });
  expect([errors, feed.handlers.length]).toEqual([['The alerts get no prices: "aapl" is another symbol now'], 0]);
  await pass(15_000);
  id = 'AAPL';
  await pass(15_000);
  expect([errors.length, feed.handlers.length, stream.isWaiting]).toEqual([1, 1, true]);
});

test('after the end nothing is heard, and no timer is left', async () => {
  const { stream, send, prices, clock, feed } = await setup();
  await send(bar(0, 99));
  stream.end();
  stream.end();
  await send(bar(0, 101));
  expect([prices(), clock.waiting, feed.ended]).toEqual([[], 0, 1]);
});

test('a bar that cannot be is no price, and nothing is compared with the one before it', async () => {
  for (const wrong of [{ open: NaN }, { low: '98' }, { time: undefined }, { high: 98 }, { low: 100 }]) {
    const each = await setup();
    await each.send(bar(5, 99), { ...bar(5, 99), ...wrong } as Bar);
    expect([wrong, each.stream.isWaiting]).toEqual([wrong, true]);
    await each.send(bar(5, 101));
    expect(each.prices()).toEqual([]);
  }
});

test('whoever shows that it waits hears when that begins and ends, and not of each price', async () => {
  const { send, changed, feed, stream } = await setup();
  await send(bar(0, 99));
  expect([changed.mock.calls.length, stream.isWaiting]).toEqual([1, false]);
  await send(bar(0, 98), bar(1, 97));
  expect(changed).toHaveBeenCalledTimes(1);
  feed.handlers[0]!.onDisconnect();
  expect([changed.mock.calls.length, stream.isWaiting]).toEqual([2, true]);
  feed.handlers[0]!.onDisconnect();
  expect(changed).toHaveBeenCalledTimes(2);
});

test('the datafeed gets its own symbol, and a few bars are enough to see a gap', async () => {
  const { feed, send } = await setup();
  await send(bar(0, 99), bar(9, 101));
  expect(feed.asked).toEqual([
    { symbol: true, interval: '1m' },
    { symbol: true, interval: '1m', limit: 10 },
  ]);
});

test('the next bar needs no question, however late in the day it is', async () => {
  const { feed, send, prices } = await setup();
  feed.isSilent = true;
  await send(bar(500, 99), bar(501, 101));
  expect([prices(), feed.asked.length]).toEqual([[101], 1]);
});

test('a datafeed that does not name the symbol in 30 seconds is failing, and is asked again', async () => {
  let answer = (_: string) => {};
  const { errors, stream, pass, feed, changed } = await setup({
    first: { time: 0, close: 99 },
    resolve: () => new Promise((resolve) => (answer = resolve)),
  });
  await pass(29_999);
  expect([stream.isFailing, errors]).toEqual([false, []]);
  await pass(1);
  // What the chart has shown before is too old by now.
  expect([stream.isFailing, stream.isWaiting, errors]).toEqual([
    true,
    true,
    ['The alerts get no prices: no answer within 30 seconds'],
  ]);
  const calls = changed.mock.calls.length;
  answer('AAPL');
  await settle();
  expect([stream.isFailing, feed.handlers.length]).toEqual([true, 0]);
  await pass(15_000);
  answer('AAPL');
  await settle();
  expect([stream.isFailing, feed.handlers.length, changed.mock.calls.length > calls]).toEqual([false, 1, true]);
  await pass(30_000);
  expect([stream.isFailing, errors.length]).toEqual([false, 1]);
});

test('a request without an answer is aborted after 30 seconds, and with the stream: a browser has few connections per host', async () => {
  const nameless = await setup({ resolve: () => new Promise(() => {}) });
  for (let i = 0; i < 6; i++) {
    await nameless.pass(30_000);
    await nameless.pass(15_000);
  }
  expect(nameless.signals.map(({ aborted }) => aborted)).toEqual([true, true, true, true, true, true, false]);
  nameless.stream.end();
  expect(nameless.signals.at(-1)!.aborted).toBe(true);
  const silent = await setup();
  silent.feed.isSilent = true;
  await silent.send(bar(0, 99), bar(9, 101));
  await silent.pass(29_999);
  expect(silent.signals.at(-1)!.aborted).toBe(false);
  await silent.pass(1);
  expect(silent.signals.at(-1)!.aborted).toBe(true);
});

test('a stream that began at once has nothing to tell', async () => {
  const { stream, changed, pass } = await setup();
  await pass(30_000);
  expect([stream.isFailing, changed.mock.calls.length]).toEqual([false, 0]);
});

test('a subscription that nobody could end is refused', async () => {
  const { errors, stream } = await setup({ end: null });
  expect([errors, stream.isFailing]).toEqual([
    ['The alerts get no prices: subscribeBars has to return a function that ends the subscription'],
    true,
  ]);
});

test('a subscription that has failed says nothing about the next one, whatever it still calls', async () => {
  let isBroken = true;
  const { feed, pass, send, prices } = await setup({
    subscribed() {
      if (isBroken) {
        throw new Error('the socket is not open yet');
      }
    },
  });
  isBroken = false;
  await pass(15_000);
  expect(feed.handlers).toHaveLength(2);
  await send(bar(0, 99));
  feed.handlers[0]!.onDisconnect();
  await send(bar(0, 101));
  expect(prices()).toEqual([101]);
});

test('an end that throws is told to the page', async () => {
  const { errors, stream } = await setup({
    end: () => {
      throw new Error('closed already');
    },
  });
  expect(() => stream.end()).not.toThrow();
  expect(errors).toEqual(['The end of subscribeBars threw: closed already']);
});

test('whenever it ends, no subscription and no timer is left', async () => {
  let answer = (_: string) => {};
  const early = await setup({ resolve: () => new Promise((resolve) => (answer = resolve)) });
  early.stream.end();
  answer('AAPL');
  await settle();
  expect([early.feed.handlers.length, early.errors]).toEqual([0, []]);
  // In the middle of the call that begins it, as when its first price ends all of this.
  const during = await setup({ subscribed: (stream) => stream.end() });
  expect([during.feed.ended, during.clock.waiting]).toEqual([1, 0]);
  const failing = await setup({ resolve: async () => 'other' });
  failing.stream.end();
  expect(failing.clock.waiting).toBe(0);
});
