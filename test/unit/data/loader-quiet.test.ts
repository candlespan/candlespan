import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Bar } from '../../../src/types.ts';
import { at, market, openChart } from '../../helpers/adapter-chart.ts';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

// No live bar comes that would tell of a gap, for example because the market has just closed.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const loading = { kind: 'loading' };
const bad = { ...bar(2), close: NaN };

test('the last trade falls between the page and the subscription: shown 1 s later, not live while the chart asks', async () => {
  const page = deferred();
  const t = await loaded(range(1, 2), page.promise);
  await tick(0.999);
  expect([t.count('bars latest'), t.states]).toEqual([1, [loading, live]]);
  await tick(0.001);
  expect([t.count('bars latest'), t.states]).toEqual([2, [loading, live, stale]]);
  page.resolve([bar(1), bar(2, 105)]);
  await flush();
  expect(t.loader.bars).toEqual([bar(1), bar(2, 105)]);
  expect(t.states).toEqual([loading, live, stale, live]);
  await tick(3600);
  expect([t.count('bars latest'), t.errors, vi.getTimerCount()]).toEqual([2, [], 0]);
});

test.each(['1m', '15m', '1D', '1W'] as const)(
  '%s from a TradingView-style datafeed: the same, not live for one request',
  async (interval) => {
    const feed = market(3000);
    feed.reply = ({ answer }) => setTimeout(answer, 800, true); // with the state at the time of the request
    const { loader, errors, state } = await openChart(feed, interval);
    await tick(0.4);
    feed.tick(at(3000, 105));
    await tick(1.4);
    expect([loader.bars.at(-1)!.close, state()]).toEqual([100, stale]);
    await tick(0.8);
    expect([loader.bars.at(-1)!.close, state(), errors]).toEqual([105, live, []]);
  },
);

test('the first bar of a new listing falls between them', async () => {
  const t = await loaded([], [bar(1)]);
  await tick(1);
  expect([t.times(), t.states.at(-1)]).toEqual([[1], live]);
});

test.each<[string, (t: Awaited<ReturnType<typeof loaded>>) => void, unknown]>([
  ['a live bar has come', (t) => t.feed.emit(bar(2)), live],
  ['the datafeed is not connected', (t) => t.feed.disconnect(), stale],
  ['three bad bars have come', (t) => [bad, bad, bad].forEach((each) => t.feed.emit(each)), stale],
  ['the chart is gone', (t) => t.loader.destroy(), live],
])('%s: nothing is asked for', async (_name, act, state) => {
  const t = await loaded(range(1, 2));
  act(t);
  await tick(3600);
  expect([t.count('bars latest'), t.states.at(-1)]).toEqual([1, state]);
});

test('a datafeed that connects later is asked once, after it has said so', async () => {
  const t = await loaded(range(1, 2), range(1, 3));
  t.feed.disconnect();
  await tick(0.5);
  t.feed.reconnect();
  await tick(3600);
  expect([t.count('bars latest'), t.times(), t.states.at(-1)]).toEqual([2, [1, 2, 3], live]);
});

test('a datafeed that is connected at once and says so is asked once', async () => {
  const t = setup(range(1, 2), new Promise<Bar[]>((resolve) => setTimeout(resolve, 5000, range(1, 3))));
  const subscribeBars = t.feed.subscribeBars.bind(t.feed);
  t.feed.subscribeBars = (request, handlers) => {
    const unsubscribe = subscribeBars(request, handlers);
    handlers.onDisconnect();
    handlers.onReconnect();
    return unsubscribe;
  };
  t.loader.load('AAPL', '1m');
  await tick(3600);
  expect([t.count('bars latest'), t.times(), t.states.at(-1)]).toEqual([2, [1, 2, 3], live]);
});

test('a chart that its page removes as soon as it is live asks for nothing', async () => {
  const t = setup(range(1, 2));
  t.react.onState = (state) => {
    if (state.kind === 'ready') {
      t.loader.destroy();
    }
  };
  t.loader.load('AAPL', '1m');
  await flush();
  expect([t.states.at(-1), vi.getTimerCount()]).toEqual([live, 0]);
});

// The device or the page slept. The old price must not go on as a live one until something trades.

/** The bars 1 and 2, live for a while. */
async function awake(...pages: Parameters<typeof loaded>) {
  const t = await loaded(range(1, 2), ...pages);
  t.feed.emit(bar(2));
  await tick(60);
  t.states.length = 0;
  return t;
}

test('the page wakes: the chart is not live until it has asked what was missed', async () => {
  const page = deferred();
  const t = await awake(page.promise, range(1, 41));
  t.tell(true);
  expect([t.count('bars latest'), t.states]).toEqual([2, [stale]]);
  page.resolve(range(1, 40));
  await flush();
  expect([t.times().length, t.states]).toEqual([40, [stale, live]]);
  // Nothing has told yet that this page was not from a cache.
  t.feed.emit(bar(41));
  await tick(60);
  expect([t.count('bars latest'), t.times().length, t.states.at(-1)]).toEqual([3, 41, live]);
});

test('the page was only hidden: nothing is asked for', async () => {
  const t = await awake();
  t.tell(false);
  await tick(60);
  expect([t.count('bars latest'), t.states]).toEqual([1, []]);
});

test('a request from before the sleep does not count', async () => {
  const t = await awake(deferred().promise, range(1, 5));
  t.feed.reconnect();
  const signal = t.feed.signals.at(-1)!;
  t.tell(true);
  await flush();
  expect([signal.aborted, t.times(), t.states]).toEqual([true, [1, 2, 3, 4, 5], [stale, live]]);
});

test.each<[string, (t: Awaited<ReturnType<typeof loaded>>) => void]>([
  ['disconnected', (t) => t.feed.disconnect()],
  ['three bad bars', (t) => [bad, bad, bad].forEach((each) => t.feed.emit(each))],
])('%s before the sleep: it is not live, and stays so', async (_name, act) => {
  const t = await awake();
  act(t);
  t.tell(true);
  await tick(60);
  expect([t.count('bars latest'), t.states]).toEqual([1, [stale]]);
});

test('the first bar after a sleep comes before the page has noticed: it shows only with what was missed before it', async () => {
  const page = deferred();
  const t = await awake(page.promise);
  t.page.ran = () => {
    t.page.ran = () => {};
    t.tell(true);
  };
  t.feed.emit(bar(3));
  expect([t.count('bars latest'), t.times(), t.states]).toEqual([2, [1, 2], [stale]]);
  page.resolve([bar(1), bar(2, 105)]);
  await tick(60);
  expect([t.loader.bars, t.states]).toEqual([
    [bar(1), bar(2, 105), bar(3)],
    [stale, live],
  ]);
});

test('a chart that is removed when that bar wakes the page takes the bar no more', async () => {
  const t = await awake();
  t.onBars.mockClear();
  t.react.onState = () => t.loader.destroy();
  t.page.ran = () => t.tell(true);
  t.feed.emit(bar(3));
  await tick(60);
  expect([t.onBars.mock.calls, t.times(), t.states]).toEqual([[], [1, 2], [stale]]);
});

test('only a chart with a subscription watches the page', async () => {
  const t = setup(new Error('down'), range(1, 2));
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.watching.size).toBe(0);
  await tick(1);
  expect(t.watching.size).toBe(1);
  t.loader.load('MSFT', '1m');
  expect(t.watching.size).toBe(0);
  await flush();
  expect(t.watching.size).toBe(1);
  t.loader.destroy();
  expect(t.watching.size).toBe(0);
});
