import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { live, loaded, range, setup, stale, tick } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Code of the datafeed and of the host runs while a repair starts. The newest call has to win.

type Test = Awaited<ReturnType<typeof loaded>>;
const never = () => new Promise<never>(() => {});

/** The bars 1 and 2, and a history request on its way that calls `act` when it is aborted. */
async function busy(what: 'an older page' | 'a repair', act: (t: Test) => void, ...pages: Test['feed']['pages']) {
  const t = await loaded(range(1, 2), never(), ...pages);
  const signals = vi.spyOn(t.feed, 'getBars');
  if (what === 'a repair') {
    t.feed.reconnect();
  } else {
    t.loader.needOlder();
  }
  signals.mock.calls[0]![1].addEventListener('abort', () => act(t));
  t.feed.calls.length = t.states.length = 0;
  const running = () => signals.mock.calls.filter(([, signal]) => !signal.aborted).length;
  return { ...t, running };
}

test.each(['an older page', 'a repair'] as const)(
  'destroy when a new repair aborts %s: nothing happens any more',
  async (what) => {
    const t = await busy(what, ({ loader }) => loader.destroy(), new Error('down'));
    t.feed.reconnect();
    await tick(60);
    expect(t.feed.calls).toEqual(['unsubscribe']);
    expect([t.states, t.errors, vi.getTimerCount()]).toEqual([[], [], 0]);
  },
);

test('destroy when the recovery from rejected bars aborts an older page: no timer is left', async () => {
  const t = await busy('an older page', ({ loader }) => loader.destroy());
  for (let i = 0; i < 3; i++) {
    t.feed.emit({ ...bar(2), close: NaN });
  }
  t.feed.emit(bar(2));
  expect(vi.getTimerCount()).toBe(0);
});

test.each(['an older page', 'a repair'] as const)(
  'load when a new repair aborts %s: only the new symbol is loaded',
  async (what) => {
    const t = await busy(what, ({ loader }) => loader.load('MSFT', '1h'), range(5, 6));
    t.feed.reconnect();
    await tick(60);
    // The second page because no live bar comes.
    expect(t.feed.calls).toEqual(['unsubscribe', 'resolve MSFT', 'bars latest', 'subscribe', 'bars latest']);
    expect(t.states).toEqual([{ kind: 'loading' }, live, stale, live]);
    expect(t.times()).toEqual([5, 6]);
  },
);

test.each([
  ['a reconnect', (t: Test) => t.feed.reconnect()],
  ['a newer price', (t: Test) => t.feed.emit(bar(4))],
])('%s when a new repair aborts an older page: one request at a time', async (_name, act) => {
  const t = await busy('an older page', act, range(2, 4));
  t.feed.reconnect();
  expect(t.running()).toBe(1);
  await tick(60);
  expect(t.feed.calls).toEqual(['bars latest']);
  expect(t.times()).toEqual([1, 2, 3, 4]);
  expect(t.states.at(-1)).toEqual(live);
});

test.each(['the report that it is not live', 'getBars'])(
  'a newer price inside %s: it wins over the one that started the repair',
  async (where) => {
    for (const rejected of [0, 3]) {
      const t = await loaded(range(1, 2), range(1, 3), range(1, 3));
      for (let i = 0; i < rejected; i++) {
        t.feed.emit({ ...bar(2), close: NaN });
      }
      const newer = () => {
        t.react.onState = () => {};
        getBars.mockRestore();
        t.feed.emit(bar(3, 12));
      };
      const original = t.feed.getBars.bind(t.feed);
      const getBars = vi.spyOn(t.feed, 'getBars');
      if (where === 'getBars') {
        getBars.mockImplementation((request, signal) => {
          newer();
          return original(request, signal);
        });
      } else {
        t.react.onState = newer;
      }
      t.feed.emit(bar(3, 11));
      await tick(60);
      expect(t.states.at(-1)).toEqual(live);
      expect(t.loader.bars.at(-1), String(rejected)).toEqual(bar(3, 12));
    }
  },
);

test('destroy when the chart gets live with a page that lacks the last bar: nothing is reported any more', async () => {
  const t = await loaded(range(1, 2));
  t.feed.getBars = async () => range(1, 1);
  t.feed.reconnect();
  t.feed.emit(bar(2));
  t.react.onState = () => t.loader.destroy();
  await tick(60);
  expect([t.states.at(-1), t.errors]).toEqual([live, []]);
});

test.each([
  ['destroy', 'the first subscribeBars'],
  ['destroy', 'one that is tried again'],
  ['load', 'the first subscribeBars'],
  ['load', 'one that is tried again'],
])('%s inside %s, and what ends the subscription throws: a warning and nothing else', async (act, which) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const t = setup(range(1, 2), range(5, 6));
  const connecting = new Error('still connecting');
  const subscribeBars = vi.spyOn(t.feed, 'subscribeBars');
  if (which === 'one that is tried again') {
    subscribeBars.mockImplementationOnce(() => {
      throw new Error('down');
    });
  }
  subscribeBars.mockImplementationOnce((_request, handlers) => {
    t.onBars.mockImplementationOnce(() => (act === 'load' ? t.loader.load('MSFT', '1h') : t.loader.destroy()));
    handlers.onBar(bar(2)); // out of a cache
    return () => {
      throw connecting;
    };
  });
  t.loader.load('AAPL', '1m');
  await tick(60);
  expect(warn.mock.calls).toEqual([['candlespan: unsubscribe failed', connecting]]);
  expect(t.times()).toEqual(act === 'load' ? [5, 6] : [1, 2]);
});
