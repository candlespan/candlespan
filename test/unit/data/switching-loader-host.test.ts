import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import type { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { flush, live, range, stale, tick } from '../../helpers/loader-setup.ts';
import { count, feedOf, loading, setup, shown } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Code of the host runs inside every callback. The newest call has to win, and nothing may stay subscribed.

const subscribed = (feed: FakeDatafeed) => count(feed, 'subscribe') - count(feed, 'unsubscribe');

/** Calls `act` when the first subscription of the feed is closed. */
function onUnsubscribe(feed: FakeDatafeed, act: () => void): void {
  const original = feed.subscribeBars.bind(feed);
  vi.spyOn(feed, 'subscribeBars').mockImplementationOnce((request, handlers) => {
    const unsubscribe = original(request, handlers);
    return () => {
      unsubscribe();
      act();
    };
  });
}

type Host = Awaited<ReturnType<typeof shown>> & { next: FakeDatafeed; last: FakeDatafeed };

const moments: [string, (t: Host, act: () => void) => void][] = [
  [
    'the not live report',
    (t, act) => {
      t.react.onState = () => {
        t.react.onState = () => {};
        act();
      };
    },
  ],
  ['unsubscribe of the old datafeed', (t, act) => onUnsubscribe(t.old, act)],
  [
    'resolveSymbol of the new datafeed',
    (t, act) => {
      vi.spyOn(t.next, 'resolveSymbol').mockImplementationOnce(() => {
        act();
        return Promise.resolve(t.next.info);
      });
    },
  ],
  [
    'getBars of the new datafeed',
    (t, act) => {
      vi.spyOn(t.next, 'getBars').mockImplementationOnce(() => {
        act();
        return Promise.resolve(range(5, 7));
      });
    },
  ],
  [
    'subscribeBars of the new datafeed',
    (t, act) => {
      const original = t.next.subscribeBars.bind(t.next);
      vi.spyOn(t.next, 'subscribeBars').mockImplementationOnce((request, handlers) => {
        const unsubscribe = original(request, handlers);
        act();
        return unsubscribe;
      });
    },
  ],
  [
    'onReplace',
    (t, act) => {
      t.react.onReplace = () => {
        t.react.onReplace = () => {};
        act();
      };
    },
  ],
  [
    'the report of the swap',
    (t, act) => {
      t.react.onState = (state) => {
        if (state.kind !== 'ready' || !state.live) {
          return;
        }
        t.react.onState = () => {};
        act();
      };
    },
  ],
];

async function hosted(moment: (t: Host, act: () => void) => void, act: (t: Host) => void): Promise<Host> {
  const old = feedOf('OLD', range(1, 2));
  const t = { ...setup(old), next: feedOf('NEW', range(5, 7)), last: feedOf('LAST', range(8, 9)) };
  moment(t, () => act(t));
  // The moments that watch the state wait for the reload.
  const { onState } = t.react;
  t.react.onState = () => {};
  t.loader.load('AAPL', '1m');
  await flush();
  t.react.onState = onState;
  t.seen.length = 0;
  t.loader.reload(t.next);
  await flush();
  return t;
}

test.each(moments)('reload inside %s wins', async (_name, moment) => {
  const t = await hosted(moment, ({ loader, last }) => loader.reload(last));
  expect(t.seen.at(-1)).toEqual([live, 'LAST', [8, 9]]);
  expect([t.old, t.next, t.last].map(subscribed)).toEqual([0, 0, 1]);
  // Info and bars of one datafeed, and neither old nor new ones look live on the way.
  const allowed = { OLD: [1, 2], NEW: [5, 6, 7], LAST: [8, 9] } as Record<string, number[]>;
  for (const [state, id, times] of t.seen) {
    expect([state.kind, times]).toEqual(['ready', allowed[id!]]);
  }
});

test.each(moments)('load inside %s wins', async (_name, moment) => {
  const t = await hosted(moment, ({ loader, last }) => loader.load('MSFT', '1h', last));
  expect(t.seen.slice(-2)).toEqual([
    [loading, undefined, []],
    [live, 'LAST', [8, 9]],
  ]);
  expect(t.last.calls).toEqual(['resolve MSFT', 'bars latest', 'subscribe']);
  expect([t.old, t.next, t.last].map(subscribed)).toEqual([0, 0, 1]);
});

test.each(moments)('a change of only the interval inside %s wins', async (_name, moment) => {
  const asked: string[] = [];
  const t = await hosted(
    (host, act) => {
      // The moments count on the first call, so they come after this.
      host.next.getBars = async (request) => {
        const { interval } = request as unknown as { interval: string };
        asked.push(interval);
        return interval === '1h' ? range(8, 9) : range(5, 7);
      };
      moment(host, act);
    },
    ({ loader }) => loader.load('AAPL', '1h'),
  );
  expect(t.seen.slice(-2)).toEqual([
    [loading, undefined, []],
    [live, 'NEW', [8, 9]],
  ]);
  expect(asked.at(-1)).toBe('1h');
  expect([t.old, t.next].map(subscribed)).toEqual([0, 1]);
  // Once for the reload, unless the change came before that had an answer.
  expect(count(t.next, 'resolve AAPL')).toBeLessThanOrEqual(1);
});

test.each(moments)('destroy inside %s ends everything', async (_name, moment) => {
  let reports = 0;
  const t = await hosted(moment, (host) => {
    host.loader.destroy();
    reports = host.seen.length;
  });
  await tick(60);
  expect(t.seen.length).toBe(reports);
  expect([t.old, t.next].map(subscribed)).toEqual([0, 0]);
  expect([...t.old.signals, ...t.next.signals].every((signal) => signal.aborted)).toBe(true);
  const calls = t.next.calls.length;
  t.loader.reload();
  t.loader.load('MSFT', '1h', t.last);
  await flush();
  expect(t.last.calls).toEqual([]);
  expect(t.next.calls.length).toBe(calls);
  expect(t.seen.length).toBe(reports);
  expect(vi.getTimerCount()).toBe(0);
});

test('a reload inside unsubscribe of a load keeps the new symbol', async () => {
  const old = feedOf('OLD', range(1, 2));
  const last = feedOf('LAST', range(8, 9));
  const t = setup(old);
  onUnsubscribe(old, () => t.loader.reload(last));
  t.loader.load('AAPL', '1m');
  await flush();
  t.seen.length = 0;
  t.loader.load('MSFT', '1h');
  await flush();
  expect(old.calls.filter((call) => call.startsWith('resolve'))).toEqual(['resolve AAPL']);
  expect(last.calls).toEqual(['resolve MSFT', 'bars latest', 'subscribe']);
  expect(t.seen).toEqual([
    [loading, undefined, []],
    [live, 'LAST', [8, 9]],
  ]);
  expect(t.replaced).toEqual([]);
});

test('the old datafeed inside the not live report cannot make its bars live again', async () => {
  const t = await shown();
  t.react.onState = () => {
    t.react.onState = () => {};
    t.old.emit(bar(3));
    t.old.disconnect();
    t.old.reconnect();
  };
  t.loader.reload(feedOf('NEW', range(5, 7)));
  await flush();
  expect(t.states()).toEqual([stale, live]);
  // Its last bar was added, and the view has to know.
  expect(t.onBars.mock.calls).toEqual([[1]]);
  expect(t.replaced).toEqual([[1, 2, 3]]);
});

test('a reload inside onReplace of a failed swap is a plain load', async () => {
  const t = await shown();
  const next = feedOf('NEW');
  vi.spyOn(next, 'resolveSymbol').mockRejectedValueOnce(new Error('expired token'));
  t.react.onReplace = () => {
    t.react.onReplace = () => {};
    t.loader.reload(feedOf('LAST', range(8, 9)));
  };
  t.loader.reload(next);
  await flush();
  expect(t.seen).toEqual([
    [stale, 'OLD', [1, 2]],
    [loading, undefined, []],
    [live, 'LAST', [8, 9]],
  ]);
});

/** Whether nothing of the feed is subscribed or requested any more. */
const ended = (feed: FakeDatafeed) => subscribed(feed) === 0 && feed.signals.every((signal) => signal.aborted);

test('destroy inside the not live report has closed the old datafeed when it returns', async () => {
  const t = await shown(new Promise(() => {}));
  t.loader.needOlder();
  let atReturn: boolean | undefined;
  t.react.onState = () => {
    t.loader.destroy();
    atReturn = ended(t.old);
    t.old.emit(bar(3));
  };
  t.loader.reload(feedOf('NEW', range(5, 7)));
  expect(atReturn).toBe(true);
  await flush();
  expect(t.onBars).not.toHaveBeenCalled();
  expect(t.times()).toEqual([1, 2]);
  expect(t.states()).toEqual([stale]);
});

test('load inside the not live report closes the old datafeed before it asks the new one', async () => {
  const t = await shown();
  const last = feedOf('LAST', range(8, 9));
  let atResolve: boolean | undefined;
  vi.spyOn(last, 'resolveSymbol').mockImplementationOnce(() => {
    atResolve = ended(t.old);
    return Promise.resolve(last.info);
  });
  t.react.onState = () => {
    t.react.onState = () => {};
    t.loader.load('MSFT', '1h', last);
  };
  t.loader.reload(feedOf('NEW', range(5, 7)));
  expect(atResolve).toBe(true);
  await flush();
  expect(t.seen.at(-1)).toEqual([live, 'LAST', [8, 9]]);
});

test('destroy inside the report of a second reload has also ended the first one', async () => {
  const t = await shown();
  const first = feedOf('A', new Promise(() => {}));
  t.loader.reload(first);
  await flush();
  expect(ended(first)).toBe(false);
  let atReturn: boolean | undefined;
  t.react.onState = () => {
    t.loader.destroy();
    atReturn = ended(first);
  };
  t.loader.reload(feedOf('B', range(5, 7)));
  expect(atReturn).toBe(true);
});

test('destroy inside an abort listener of the old datafeed has closed it when it returns', async () => {
  const t = await shown(new Promise(() => {}));
  let signal: AbortSignal | undefined;
  const original = t.old.getBars.bind(t.old);
  vi.spyOn(t.old, 'getBars').mockImplementation((request, given) => {
    signal = given;
    return original(request, given);
  });
  t.loader.needOlder();
  await flush();
  let left = -1;
  signal!.addEventListener('abort', () => {
    t.loader.destroy();
    left = subscribed(t.old);
  });
  t.loader.reload(feedOf('NEW', range(5, 7)));
  expect(left).toBe(0);
});
