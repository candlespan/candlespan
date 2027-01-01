import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import type { SymbolInfo } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { deferred, flush, live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a live bar while disconnected does not enter the repair of an empty list', async () => {
  const page = deferred();
  const t = await loaded([], page.promise, range(55, 70), range(45, 54));
  t.feed.disconnect();
  t.feed.reconnect();
  t.feed.disconnect();
  t.feed.emit(bar(61));
  page.resolve(range(1, 50));
  await flush();
  expect(t.times()).toEqual(range(1, 50).map((b) => b.time));
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(range(1, 70).map((b) => b.time));
  expect(t.states.at(-1)).toEqual(live);
});

test('a live bar while disconnected is ignored when no bars are loaded', async () => {
  const t = await loaded([]);
  t.feed.disconnect();
  t.feed.emit(bar(61));
  expect(t.times()).toEqual([]);
});

test('an empty repair of an empty list changes no bars', async () => {
  const t = await loaded([], []);
  t.feed.reconnect();
  await flush();
  expect(t.onBars).not.toHaveBeenCalled();
});

test('a merge that reaches older bars reopens history', async () => {
  const t = await loaded([], range(55, 70));
  t.feed.emit(bar(61));
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual(range(55, 70).map((b) => b.time));
  t.loader.needOlder();
  expect(t.feed.calls.at(-1)).toBe('bars before 55');
});

test('an ended history stays ended when the oldest bar does not change', async () => {
  const t = await loaded(range(5, 6), [], range(6, 8));
  t.loader.needOlder();
  await flush();
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual([5, 6, 7, 8]);
  const calls = t.feed.calls.length;
  t.loader.needOlder();
  expect(t.feed.calls.length).toBe(calls);
});

test('retry() replaces a first-page retry that is in flight', async () => {
  const hanging = deferred();
  const t = await loaded(new Error('down'), hanging.promise, [bar(1)]);
  await tick(1);
  const signal = t.feed.signals.at(-1)!;
  t.loader.retry();
  expect(signal.aborted).toBe(true);
  await flush();
  expect(t.times()).toEqual([1]);
  expect(t.states.at(-1)).toEqual(live);
  hanging.resolve([bar(9)]);
  await flush();
  expect(t.times()).toEqual([1]);
});

test.each(['destroy', 'load'] as const)('%s() in the failed state handler silences a final error', async (action) => {
  const feed = new FakeDatafeed();
  feed.info.intervals = [];
  const onError = vi.fn();
  let calls = 0;
  const loader: Loader = new Loader(feed, {
    onBars: () => {},
    onState: (state: LoaderState) => {
      if (state.kind !== 'failed' || calls++) {
        return;
      }
      if (action === 'destroy') {
        loader.destroy();
      } else {
        loader.load('MSFT', '1m');
      }
    },
    onError,
  });
  loader.load('AAPL', '1m');
  await flush();
  // the second load fails too and reports its own error
  expect(onError).toHaveBeenCalledTimes(action === 'destroy' ? 0 : 1);
});

test('a bar of the last period inside subscribeBars does not flash not live', async () => {
  const t = setup([bar(1), bar(2)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    handlers.onBar({ ...bar(2), close: NaN });
    handlers.onBar(bar(2, 9));
    return () => {};
  });
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.loader.bars).toEqual([bar(1), bar(2, 9)]);
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
});

test('a newer bar and a disconnect inside subscribeBars', async () => {
  const t = setup([bar(1), bar(2)], [bar(2), bar(3), bar(4)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    handlers.onBar(bar(4));
    handlers.onDisconnect();
    return () => {};
  });
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.states).toEqual([{ kind: 'loading' }, stale]);
});

test('a reconnect inside subscribeBars repairs', async () => {
  const t = setup([bar(1), bar(2)], [bar(2), bar(3)]);
  vi.spyOn(t.feed, 'subscribeBars').mockImplementationOnce((_request, handlers) => {
    handlers.onReconnect();
    return () => {};
  });
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.times()).toEqual([1, 2, 3]);
  expect(t.states.at(-1)).toEqual(live);
});

test('a symbol that resolves after a switch is ignored', async () => {
  const t = setup([bar(7)]);
  let resolve!: (info: SymbolInfo) => void;
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(() => new Promise((done) => (resolve = done)));
  t.loader.load('AAPL', '1m');
  t.loader.load('MSFT', '1m');
  await flush();
  resolve({ ...t.feed.info, id: 'OLD' });
  await flush();
  expect(t.loader.symbol).toEqual(t.feed.info);
  expect(t.times()).toEqual([7]);
  expect(t.count('bars latest')).toBe(1);
  expect(t.count('subscribe')).toBe(1);
});

test('complete is false after a page and true after an empty older page, and is reported', async () => {
  const t = await loaded([bar(3), bar(4)], [bar(1), bar(2)], []);
  expect(t.loader.complete).toBe(false);
  t.loader.needOlder();
  await flush();
  expect(t.loader.complete).toBe(false);
  t.onBars.mockClear();
  t.onBars.mockImplementation(() => expect(t.loader.complete).toBe(true));
  t.loader.needOlder();
  await flush();
  expect(t.loader.complete).toBe(true);
  expect(t.onBars.mock.calls).toEqual([[0]]);
});

test('bars that replace the loaded ones are not complete', async () => {
  const t = await loaded(range(5, 6), [], range(16, 18));
  t.loader.needOlder();
  await flush();
  expect(t.loader.complete).toBe(true);
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual([16, 17, 18]);
  expect(t.loader.complete).toBe(false);
});

test('a failure of the symbol before a switch does not touch the new one', async () => {
  const t = setup([bar(7)]);
  let reject!: (reason: unknown) => void;
  vi.spyOn(t.feed, 'resolveSymbol').mockImplementationOnce(() => new Promise((_done, fail) => (reject = fail)));
  t.loader.load('NOPE', '1m');
  t.loader.load('MSFT', '1m');
  reject(new Error('Unknown symbol'));
  await flush();
  expect(t.states).toEqual([{ kind: 'loading' }, live]);
  expect(t.errors).toEqual([]);
});

test.each(['first page', 'repair'])(
  'a %s that fails after a switch is not reported or asked for again',
  async (request) => {
    const page = deferred();
    const t = await loaded(...(request === 'repair' ? [range(1, 3)] : []), page.promise, range(7, 8));
    if (request === 'repair') {
      t.feed.reconnect();
    }
    t.loader.load('MSFT', '1m');
    const requests = t.count('bars latest');
    page.reject(new Error('late'));
    await tick(60);
    expect(t.times()).toEqual([7, 8]);
    expect(t.states.at(-1)).toEqual(live);
    expect(t.errors).toEqual([]);
    expect(t.count('bars latest')).toBe(requests + 2); // and once more because no live bar comes
  },
);

test('a switch while the bars of a repair are announced starts from nothing', async () => {
  const t = await loaded(range(1, 3), range(3, 4), deferred().promise);
  t.onBars.mockImplementationOnce(() => t.loader.load('MSFT', '1m'));
  t.feed.reconnect();
  await flush();
  expect(t.times()).toEqual([]);
  expect(t.states.at(-1)).toEqual({ kind: 'loading' });
});

// Any call out of the loader can run code of the host, which may remove the chart.
test.each<[string, string[], (t: ReturnType<typeof setup>) => void]>([
  ['it hears that it loads', [], ({ react, loader }) => (react.onState = () => loader.destroy())],
  [
    'its first bars arrive',
    ['resolve AAPL', 'bars latest'],
    ({ onBars, loader }) => onBars.mockImplementation(() => loader.destroy()),
  ],
  [
    'it hears that its first page failed',
    ['resolve AAPL', 'bars latest'],
    ({ feed, react, loader }) => {
      feed.pages = [new Error('down')];
      react.onState = ({ kind }) => void (kind === 'failed' && loader.destroy());
    },
  ],
  [
    'it hears that it has no live data',
    ['resolve AAPL', 'bars latest'],
    ({ feed, react, loader }) => {
      feed.subscribeBars = () => {
        throw new Error('no socket');
      };
      react.onState = ({ kind }) => void (kind === 'ready' && loader.destroy());
    },
  ],
  [
    'it subscribes, which then fails',
    ['resolve AAPL', 'bars latest'],
    ({ feed, loader }) => {
      feed.subscribeBars = () => {
        loader.destroy();
        throw new Error('no socket');
      };
    },
  ],
])('a chart that is destroyed when %s asks for nothing more and reports nothing', async (_when, calls, prepare) => {
  const t = setup(range(1, 3));
  prepare(t);
  let heard = NaN; // states until then
  const { destroy } = t.loader;
  t.loader.destroy = () => {
    destroy.call(t.loader);
    heard = t.states.length;
  };
  t.loader.load('AAPL', '1m');
  await tick(60);
  expect(t.states).toHaveLength(heard);
  expect(t.feed.calls).toEqual(calls);
  expect(t.errors).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

test('a chart that is destroyed when it hears of a repair does not ask for it', async () => {
  const t = await loaded(range(1, 3));
  t.react.onState = () => t.loader.destroy();
  t.feed.reconnect();
  await tick(60);
  expect(t.feed.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe', 'unsubscribe']);
});

test('an unsubscribe that throws does not stop a switch', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const t = setup([bar(1)], [bar(7)]);
  const cause = new Error('socket is gone');
  t.feed.subscribeBars = () => () => {
    throw cause;
  };
  t.loader.load('AAPL', '1m');
  await flush();
  t.loader.load('MSFT', '1m');
  await flush();
  expect(t.times()).toEqual([7]);
  expect(t.states.at(-1)).toEqual(live);
  expect(warn).toHaveBeenCalledWith(expect.any(String), cause);
});

test('a chart that its datafeed destroys during a switch loads nothing', async () => {
  const t = setup([bar(1)]);
  t.feed.subscribeBars = () => () => t.loader.destroy();
  t.loader.load('AAPL', '1m');
  await flush();
  t.loader.load('MSFT', '1m');
  await flush();
  expect(t.feed.calls).toEqual(['resolve AAPL', 'bars latest']);
  expect(t.states.at(-1)).toEqual(live);
});
