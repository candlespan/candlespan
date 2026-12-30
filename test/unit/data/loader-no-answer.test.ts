import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, live, loaded, range, setup, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a repair page that never comes is reported and asked for again', async () => {
  const t = await loaded(range(1, 3), deferred().promise, range(2, 5));
  t.feed.reconnect();
  for (let i = 0; i < 360; i++) {
    t.feed.emit(bar(5, i));
    await tick(10);
  }
  expect(t.errors.map((error) => [error.code, error.message])).toEqual([['datafeed', 'no answer within 60 seconds']]);
  expect([t.states.at(-1), t.times()]).toEqual([live, [1, 2, 3, 4, 5]]);
});

test('a first page that never comes is reported after 60 s and asked for again', async () => {
  const t = await loaded(deferred().promise, range(1, 3));
  await tick(59.999);
  expect(t.errors).toEqual([]);
  await tick(0.001);
  expect(t.errors.map((error) => error.code)).toEqual(['datafeed']);
  await tick(1);
  expect([t.states.at(-1), t.times()]).toEqual([live, [1, 2, 3]]);
  await tick(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('an older page that never comes is reported and asked for again', async () => {
  const t = await loaded(range(5, 6), deferred().promise, range(1, 4));
  t.feed.emit(bar(6));
  t.loader.needOlder();
  await tick(61);
  expect(t.errors.map((error) => error.code)).toEqual(['datafeed']);
  expect(t.times()).toEqual([1, 2, 3, 4, 5, 6]);
});

test('a symbol that never comes is reported, and a retry asks for it again', async () => {
  const t = setup(range(1, 3));
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(() => new Promise(() => {}));
  t.loader.load('AAPL', '1m');
  await tick(60);
  expect(t.states.at(-1)).toEqual({ kind: 'failed', message: 'no answer within 60 seconds' });
  expect(t.errors.map((error) => error.code)).toEqual(['datafeed']);
  t.loader.retry();
  await flush();
  expect(t.states.at(-1)).toEqual(live);
});

test('a chart that is removed while it waits leaves no timer behind', async () => {
  const waiting = await loaded(deferred().promise);
  waiting.loader.destroy();
  const t = setup();
  t.feed.resolveSymbol = () => new Promise(() => {});
  t.loader.load('AAPL', '1m');
  t.loader.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

// A request that was given up must not keep its connection: a browser opens only six per host with HTTP/1.1.

test('requests do not pile up while the server does not answer', async () => {
  const t = await loaded(...Array.from({ length: 20 }, () => deferred().promise));
  await tick(600);
  const [, ...pages] = t.feed.signals; // the first one is that of the symbol
  expect(pages.length).toBeGreaterThan(5);
  expect(pages.filter((signal) => !signal.aborted).length).toBeLessThanOrEqual(1);
});

test('a page that comes in time is not aborted by the limit', async () => {
  const t = await loaded(range(1, 3));
  await tick(120);
  expect(t.feed.signals.map((signal) => signal.aborted)).toEqual([false, false, false]);
});

test('a datafeed that rejects when it is aborted is still reported as late', async () => {
  const t = setup();
  t.feed.resolveSymbol = (_symbol, signal) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  t.loader.load('AAPL', '1m');
  await tick(60);
  expect(t.errors.map(({ message }) => message)).toEqual(['no answer within 60 seconds']);
});
