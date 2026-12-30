import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, range, stale, tick } from '../../helpers/loader-setup.ts';
import { count, feedOf, loading, setup, shown } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('old bars stay, not live, until the new page is there', async () => {
  const t = await shown();
  const page = deferred();
  const next = feedOf('NEW', page.promise);
  next.info = { ...next.info, tickSize: 0.5, timezone: 'Asia/Tokyo' };
  t.loader.reload(next);
  await flush();
  expect(t.seen).toEqual([[stale, 'OLD', [1, 2]]]);
  expect(t.times()).toEqual([1, 2]);
  // The new symbol is resolved by now, but these bars belong to the old tick size and timezone.
  expect(next.calls).toEqual(['resolve AAPL', 'bars latest']);
  expect(t.loader.symbol).toEqual(t.old.info);
  page.resolve(range(5, 7));
  await flush();
  expect(t.loader.symbol).toEqual(next.info);
  expect(t.seen).toEqual([
    [stale, 'OLD', [1, 2]],
    [live, 'NEW', [5, 6, 7]],
  ]);
  expect(t.replaced).toEqual([[1, 2]]);
  expect(t.onBars).not.toHaveBeenCalled();
  next.emit(bar(7, 9));
  next.emit(bar(8));
  expect(t.onBars.mock.calls).toEqual([[0], [1]]);
  expect(t.times()).toEqual([5, 6, 7, 8]);
});

test('reload() asks the same datafeed for everything again', async () => {
  const t = await shown([bar(1, 5), bar(2, 5)]);
  t.loader.reload();
  await flush();
  expect(t.old.calls).toEqual([
    'resolve AAPL',
    'bars latest',
    'subscribe',
    'unsubscribe',
    'resolve AAPL',
    'bars latest',
    'subscribe',
  ]);
  expect(t.loader.bars).toEqual([bar(1, 5), bar(2, 5)]);
  expect(t.states()).toEqual([stale, live]);
});

test('late history and late live bars of the old datafeed are ignored', async () => {
  const older = deferred();
  const t = await shown(older.promise);
  t.loader.needOlder();
  const page = deferred();
  t.loader.reload(feedOf('NEW', page.promise));
  t.old.emit(bar(3));
  t.old.disconnect();
  t.old.reconnect();
  older.resolve([bar(0)]);
  await flush();
  expect(t.times()).toEqual([1, 2]);
  page.resolve(range(5, 7));
  await flush();
  t.old.emit(bar(8));
  t.old.disconnect();
  await flush();
  expect(t.times()).toEqual([5, 6, 7]);
  expect(t.states()).toEqual([stale, live]);
  expect(t.old.signals.every((signal) => signal.aborted)).toBe(true);
  expect(t.errors).toEqual([]);
});

test('live bars of the new datafeed that arrive before its page are not lost', async () => {
  const t = await shown();
  const page = deferred();
  const next = feedOf('NEW', page.promise, range(6, 9));
  // They were held back until somebody listens, and the page is too old for them.
  vi.spyOn(next, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    next.handlers.push(handlers);
    handlers.onBar(bar(9, 11));
    return () => {};
  });
  t.loader.reload(next);
  page.resolve(range(5, 7));
  await flush();
  expect(t.loader.bars).toEqual([...range(5, 8), bar(9, 11)]);
  expect(t.seen).toEqual([
    [stale, 'OLD', [1, 2]],
    [stale, 'NEW', [5, 6, 7]],
    [live, 'NEW', [5, 6, 7, 8, 9]],
  ]);
});

test('a live bar inside subscribeBars that fits the page is there at the swap', async () => {
  const t = await shown();
  const next = feedOf('NEW', range(5, 7));
  vi.spyOn(next, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    handlers.onBar(bar(7, 11));
    return () => {};
  });
  t.loader.reload(next);
  await flush();
  expect(t.loader.bars).toEqual([bar(5), bar(6), bar(7, 11)]);
  expect(t.states()).toEqual([stale, live]);
  expect(t.onBars).not.toHaveBeenCalled();
});

test('the old subscription is closed at once, and not before the chart says not live', async () => {
  const t = await shown();
  const next = feedOf('NEW');
  const order: string[] = [];
  t.react.onState = (state) => order.push(`${JSON.stringify(state)} ${count(t.old, 'unsubscribe')}`);
  vi.spyOn(next, 'resolveSymbol').mockImplementation(() => {
    order.push(`resolve ${count(t.old, 'unsubscribe')}`);
    return new Promise(() => {});
  });
  t.loader.reload(next);
  expect(order).toEqual([`${JSON.stringify(stale)} 0`, 'resolve 1']);
});

test('the new datafeed fails', async () => {
  const t = await shown();
  const next = feedOf('NEW');
  vi.spyOn(next, 'resolveSymbol').mockRejectedValueOnce(new Error('expired token'));
  t.loader.reload(next);
  await flush();
  const failed = { kind: 'failed', message: 'expired token' };
  expect(t.seen).toEqual([
    [stale, 'OLD', [1, 2]],
    [failed, undefined, []],
  ]);
  expect(t.errors.map((error) => error.message)).toEqual(['expired token']);
  next.pages = [range(5, 7)];
  t.loader.retry();
  await flush();
  expect(t.states().slice(2)).toEqual([loading, live]);
  expect(t.times()).toEqual([5, 6, 7]);
  expect(t.onBars.mock.calls).toEqual([[3]]);
  expect(count(t.old, 'resolve AAPL')).toBe(1);
});

test('a failed first page of the new datafeed is asked for again', async () => {
  const t = await shown();
  t.loader.reload(feedOf('NEW', new Error('busy'), range(5, 7)));
  await flush();
  expect(t.seen.at(-1)).toEqual([{ kind: 'failed', message: 'busy' }, 'NEW', []]);
  await tick(1);
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [5, 6, 7]]);
});

test('the new datafeed has no bars', async () => {
  const t = await shown();
  t.loader.reload(feedOf('NEW', []));
  await flush();
  expect(t.seen).toEqual([
    [stale, 'OLD', [1, 2]],
    [{ kind: 'empty' }, 'NEW', []],
  ]);
});

test('three reloads in a row', async () => {
  const t = await shown();
  const feeds = ['A', 'B', 'C'].map((id) => feedOf(id, range(5, 7)));
  for (const feed of feeds) {
    t.loader.reload(feed);
    expect(count(feed, 'resolve AAPL')).toBe(1);
  }
  await flush();
  expect(feeds.map((feed) => count(feed, 'subscribe'))).toEqual([0, 0, 1]);
  expect(feeds.map((feed) => feed.signals[0]!.aborted)).toEqual([true, true, false]);
  expect(t.seen.at(-1)).toEqual([live, 'C', [5, 6, 7]]);
  expect(t.replaced).toEqual([[1, 2]]);
});

test('a reload during a repair of the old bars', async () => {
  const gap = deferred();
  const t = await shown(gap.promise);
  t.old.reconnect();
  t.loader.reload(feedOf('NEW', range(5, 7)));
  gap.resolve(range(1, 4));
  await flush();
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [5, 6, 7]]);
  expect(t.replaced).toEqual([[1, 2]]);
});

test('load during a reload clears at once', async () => {
  const t = await shown();
  const never = feedOf('A', new Promise(() => {}));
  t.loader.reload(never);
  await flush();
  const next = feedOf('B', range(8, 9));
  t.loader.load('MSFT', '1h', next);
  expect(t.seen.slice(1)).toEqual([[loading, undefined, []]]);
  expect(never.signals.every((signal) => signal.aborted)).toBe(true);
  await flush();
  expect(next.calls).toEqual(['resolve MSFT', 'bars latest', 'subscribe']);
  expect(t.seen.at(-1)).toEqual([live, 'B', [8, 9]]);
  expect(t.replaced).toEqual([]);
  // Later loads stay with the newest datafeed and symbol.
  t.loader.reload();
  t.loader.load('TSLA', '1h');
  expect(next.calls.slice(3)).toEqual(['unsubscribe', 'resolve MSFT', 'resolve TSLA']);
});

test.each(['loading', 'failed', 'empty'] as const)('reload while %s is a plain load', async (kind) => {
  const t = setup(feedOf('OLD', kind === 'failed' ? new Error('down') : kind === 'empty' ? [] : new Promise(() => {})));
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states().at(-1)!.kind).toBe(kind);
  t.seen.length = 0;
  t.loader.reload(feedOf('NEW', range(5, 7)));
  expect(t.seen).toEqual([[loading, undefined, []]]);
  await flush();
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [5, 6, 7]]);
  expect(t.replaced).toEqual([]);
  expect(t.onBars.mock.calls).toEqual([[3]]);
});

test('needOlder during a reload does nothing', async () => {
  const t = await shown();
  const next = feedOf('NEW', new Promise(() => {}));
  t.loader.reload(next);
  await flush();
  const calls = [t.old.calls.length, next.calls.length];
  t.loader.needOlder();
  await flush();
  expect([t.old.calls.length, next.calls.length]).toEqual(calls);
});

test('complete is the one of the bars that are shown', async () => {
  const t = await shown([]);
  expect(t.loader.complete).toBe(false);
  t.loader.needOlder();
  await flush();
  expect(t.loader.complete).toBe(true);
  t.loader.reload(feedOf('NEW', range(5, 7)));
  expect(t.loader.complete).toBe(true);
  await flush();
  expect(t.loader.complete).toBe(false);
});

test('olderFailed: a page of the bars that are shown is asked for again, which ends with a reload', async () => {
  const t = await shown(new Error('no'));
  expect(t.loader.olderFailed).toBe(false);
  t.loader.needOlder();
  await flush();
  expect(t.loader.olderFailed).toBe(true);
  t.loader.reload(feedOf('NEW', range(1, 2)));
  expect(t.loader.olderFailed).toBe(false);
  await flush();
  expect(t.loader.olderFailed).toBe(false);
});
