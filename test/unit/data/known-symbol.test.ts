// An interval change keeps the symbol that the datafeed has resolved already.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SymbolInfo } from '../../../src/types.ts';
import { deferred, flush, live, range, stale } from '../../helpers/loader-setup.ts';
import { count, feedOf, loading, setup, shown } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const unavailable = { kind: 'failed', message: 'Interval not available' };

test('an interval change asks getBars with the very object that resolveSymbol gave, without asking for the symbol again', async () => {
  const t = await shown(range(5, 7), range(8, 9));
  const getBars = vi.spyOn(t.old, 'getBars');
  const subscribeBars = vi.spyOn(t.old, 'subscribeBars');
  for (const interval of ['1h', '1D'] as const) {
    t.loader.load('AAPL', interval);
    await flush();
  }
  expect(t.old.calls.slice(3)).toEqual([
    'unsubscribe',
    'bars latest',
    'subscribe',
    'unsubscribe',
    'bars latest',
    'subscribe',
  ]);
  for (const spy of [getBars, subscribeBars]) {
    expect(spy.mock.calls.map(([request]) => (request as { interval: string }).interval)).toEqual(['1h', '1D']);
    // An adapter may know its symbols by identity.
    for (const [request] of spy.mock.calls) {
      expect((request as { symbol: SymbolInfo }).symbol).toBe(t.old.info);
    }
  }
  // The bars of the old interval are gone at once.
  expect(t.seen).toEqual([
    [loading, undefined, []],
    [live, 'OLD', [5, 6, 7]],
    [loading, undefined, []],
    [live, 'OLD', [8, 9]],
  ]);
});

test('two changes at once: only the last interval is asked for, and the symbol not at all', async () => {
  const t = await shown(range(5, 7));
  t.loader.load('AAPL', '1h');
  t.loader.load('AAPL', '1D');
  await flush();
  expect(t.old.calls.slice(3)).toEqual(['unsubscribe', 'bars latest', 'subscribe']);
  expect(t.seen.at(-1)).toEqual([live, 'OLD', [5, 6, 7]]);
});

test('the symbol is asked for again: another symbol', async () => {
  const t = await shown(range(5, 7), range(8, 9));
  t.loader.load('MSFT', '1m');
  await flush();
  // The first one again: only the newest symbol is kept.
  t.loader.load('AAPL', '1h');
  await flush();
  expect(t.old.calls.filter((call) => call.startsWith('resolve'))).toEqual([
    'resolve AAPL',
    'resolve MSFT',
    'resolve AAPL',
  ]);
});

test('the symbol is asked for again: another datafeed', async () => {
  const t = await shown();
  const next = feedOf('NEW', range(5, 7), range(8, 9));
  t.loader.load('AAPL', '1h', next);
  await flush();
  expect(next.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe']);
  // The same one named again is no other one.
  t.loader.load('AAPL', '1D', next);
  await flush();
  expect(count(next, 'resolve AAPL')).toBe(1);
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [8, 9]]);
});

test('the symbol is asked for again: reload(), and the next interval change has the new one', async () => {
  const t = await shown(range(1, 2), range(5, 7));
  const next = { ...t.old.info, tickSize: 0.5 };
  t.old.info = next;
  t.loader.reload();
  await flush();
  expect(count(t.old, 'resolve AAPL')).toBe(2);
  const getBars = vi.spyOn(t.old, 'getBars');
  t.loader.load('AAPL', '1h');
  await flush();
  expect(count(t.old, 'resolve AAPL')).toBe(2);
  expect(getBars.mock.calls[0]![0]).toMatchObject({ interval: '1h' });
  expect((getBars.mock.calls[0]![0] as { symbol: SymbolInfo }).symbol).toBe(next);
  expect(t.loader.symbol!.tickSize).toBe(0.5);
});

test('the symbol is asked for again: another chart made the datafeed turn its one object into another symbol', async () => {
  const t = await shown(range(5, 7));
  t.old.info.id = 'MSFT';
  vi.spyOn(t.old, 'resolveSymbol').mockImplementation(async (id) => Object.assign(t.old.info, { id }));
  t.loader.load('AAPL', '1h');
  await flush();
  expect(t.seen.at(-1)).toEqual([live, 'AAPL', [5, 6, 7]]);
});

test('the symbol is asked for again: an interval change while a reload waits for it', async () => {
  const t = await shown(range(5, 7));
  t.loader.reload();
  t.loader.load('AAPL', '1h');
  expect(count(t.old, 'resolve AAPL')).toBe(3);
  await flush();
  expect(t.states()).toEqual([stale, loading, live]);
});

test('the symbol is asked for again: retry() after a failure', async () => {
  const t = await shown(new Error('down'), range(5, 7));
  t.loader.load('AAPL', '1h');
  await flush();
  expect(t.states().at(-1)).toEqual({ kind: 'failed', message: 'down' });
  expect(count(t.old, 'resolve AAPL')).toBe(1);
  t.loader.retry();
  await flush();
  expect(count(t.old, 'resolve AAPL')).toBe(2);
  expect(t.seen.at(-1)).toEqual([live, 'OLD', [5, 6, 7]]);
});

test('the symbol is asked for again: a change before it was resolved, and after it was not', async () => {
  const t = setup(feedOf('OLD', range(5, 7)));
  const resolve = vi.spyOn(t.old, 'resolveSymbol').mockReturnValueOnce(new Promise(() => {}));
  t.loader.load('AAPL', '1m');
  await flush();
  resolve.mockRejectedValueOnce(new Error('expired token'));
  t.loader.load('AAPL', '1h');
  await flush();
  resolve.mockResolvedValueOnce({ ...t.old.info, tickSize: 0 });
  t.loader.load('AAPL', '1D');
  await flush();
  t.loader.load('AAPL', '1m');
  await flush();
  expect(resolve).toHaveBeenCalledTimes(4);
  expect(t.errors.map((error) => error.code)).toEqual(['datafeed', 'invalid-data']);
  expect(t.seen.at(-1)).toEqual([live, 'OLD', [5, 6, 7]]);
});

test('an interval that the known symbol does not offer: "Interval not available" without a request, and back again', async () => {
  const t = await shown(range(5, 7));
  t.loader.load('AAPL', '5m');
  // Not before the call has returned, as with a request.
  expect(t.states()).toEqual([loading]);
  await flush();
  expect(t.seen.slice(1)).toEqual([[unavailable, 'OLD', []]]);
  expect(t.errors.map((error) => error.code)).toEqual(['interval-unavailable']);
  expect(t.old.calls.slice(3)).toEqual(['unsubscribe']);
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.old.calls.slice(4)).toEqual(['bars latest', 'subscribe']);
  expect(t.seen.at(-1)).toEqual([live, 'OLD', [5, 6, 7]]);
});

test('history still comes before subscribeBars', async () => {
  const page = deferred();
  const t = await shown(page.promise);
  t.loader.load('AAPL', '1h');
  await flush();
  expect(t.old.calls.slice(3)).toEqual(['unsubscribe', 'bars latest']);
  page.resolve(range(5, 7));
  await flush();
  expect(t.old.calls.slice(5)).toEqual(['subscribe']);
});

test('a late page and late live bars of the old interval never show under the new one', async () => {
  const older = deferred();
  const page = deferred();
  const t = await shown(older.promise, page.promise);
  t.loader.needOlder();
  t.loader.load('AAPL', '1h');
  t.old.emit(range(3, 3)[0]!);
  older.resolve(range(0, 0));
  await flush();
  expect(t.loader.bars).toEqual([]);
  page.resolve(range(5, 7));
  await flush();
  t.old.handlers[0]!.onBar(range(8, 8)[0]!);
  t.old.handlers[0]!.onDisconnect();
  expect(t.seen).toEqual([
    [loading, undefined, []],
    [live, 'OLD', [5, 6, 7]],
  ]);
  expect(t.times()).toEqual([5, 6, 7]);
});
