import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { flush, live, range, setup, stale, tick } from '../../helpers/loader-setup.ts';
import { count, feedOf, loading, shown } from '../../helpers/switching-setup.ts';

// One failed call must not end a chart: the symbol is asked for again, as the history is.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const failed = (message: string) => ({ kind: 'failed', message });
const down = () => Promise.reject(new Error('down'));

test('a symbol that failed once is asked for again after 1 s, and the message is there at once', async () => {
  const t = setup(range(1, 3));
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(down);
  t.loader.load('AAPL', '1m');
  await flush();
  expect([t.states, t.errors.map(({ code, message }) => [code, message])]).toEqual([
    [loading, failed('down')],
    [['datafeed', 'down']],
  ]);
  await tick(1);
  expect([t.states.at(-1), t.times()]).toEqual([live, [1, 2, 3]]);
});

test('the same when it throws at once, or gives no answer', async () => {
  const t = setup(range(1, 3));
  vi.spyOn(t.feed, 'resolveSymbol')
    .mockImplementationOnce(() => {
      throw new Error('not ready');
    })
    .mockImplementationOnce(() => new Promise(() => {}));
  t.loader.load('AAPL', '1m');
  expect(t.errors).toEqual([]); // not before createChart has returned
  await tick(1);
  await tick(60);
  expect(t.errors.map(({ message }) => message)).toEqual(['not ready', 'no answer within 60 seconds']);
  await tick(2);
  expect(t.states.at(-1)).toEqual(live);
});

test('a symbol that does not exist: the message stays, and the server is asked less and less, at last every 30 s', async () => {
  const t = setup();
  const asked: number[] = [];
  const start = Date.now();
  t.feed.resolveSymbol = async () => {
    asked.push((Date.now() - start) / 1000);
    throw new Error('Unknown symbol');
  };
  t.loader.load('NOPE', '1m');
  await tick(95);
  expect(asked).toEqual([0, 1, 3, 7, 15, 31, 61, 91]);
  expect(t.states).toEqual([loading, failed('Unknown symbol')]);
  t.loader.retry();
  expect(asked.at(-1)).toBe(95);
  t.loader.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

test.each([
  ['broken', { tickSize: 0 }, 'The data could not be read'],
  ['without the interval', { intervals: [] }, 'Interval not available'],
])('a symbol that is %s after a failure is final', async (_name, change, message) => {
  const t = setup(range(1, 3));
  t.feed.info = { ...t.feed.info, ...change };
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(down);
  t.loader.load('AAPL', '1m');
  await tick(3600);
  expect([t.states.at(-1), t.errors.length, t.count('resolve AAPL')]).toEqual([failed(message), 2, 1]);
});

test('another symbol while the old one is asked for again', async () => {
  const t = setup(range(1, 3));
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(down);
  t.loader.load('NOPE', '1m');
  await flush();
  t.loader.load('AAPL', '1m');
  await tick(0.5);
  expect([t.states.at(-1), t.feed.calls]).toEqual([live, ['resolve AAPL', 'bars latest', 'subscribe']]);
});

test.each(['resolveSymbol', 'getBars'] as const)(
  'a reload whose %s fails keeps the bars, not live, and asks on',
  async (method) => {
    const t = await shown(range(1, 4));
    vi.spyOn(t.old, method).mockImplementationOnce(down);
    t.loader.reload();
    await tick(0.9);
    expect([t.seen, t.errors.map(({ message }) => message)]).toEqual([[[stale, 'OLD', [1, 2]]], ['down']]);
    await tick(0.1);
    expect(t.seen.slice(1)).toEqual([[live, 'OLD', [1, 2, 3, 4]]]);
    expect(count(t.old, 'subscribe')).toBe(2);
  },
);

test('a reload that finds the interval gone shows it, and no old bars', async () => {
  const t = await shown();
  vi.spyOn(t.old, 'resolveSymbol')
    .mockImplementationOnce(down)
    .mockResolvedValueOnce({ ...t.old.info, intervals: ['1D'] });
  t.loader.reload();
  await tick(1);
  expect(t.seen.at(-1)).toEqual([failed('Interval not available'), 'OLD', []]);
});

test('a reload behind a new datafeed that has not come yet: its failure shows, because its symbol can be another one', async () => {
  const t = await shown();
  const next = feedOf('NEW', range(5, 7));
  vi.spyOn(next, 'resolveSymbol')
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementationOnce(down);
  t.loader.reload(next);
  t.loader.reload();
  await flush();
  expect(t.seen.at(-1)).toEqual([failed('down'), undefined, []]);
  await tick(1);
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [5, 6, 7]]);
  next.emit(bar(7));
  vi.spyOn(next, 'resolveSymbol').mockImplementationOnce(down);
  t.loader.reload(); // now the bars are its own
  await flush();
  expect(t.seen.at(-1)).toEqual([stale, 'NEW', [5, 6, 7]]);
});
