import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import type { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { deferred, flush, live, range, stale, tick } from '../../helpers/loader-setup.ts';
import { count, feedOf, loading, shown } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// A trader who studies older prices keeps the place: the bars of a reload wait until they reach back to it.

const older = (feed: FakeDatafeed) => feed.calls.filter((call) => call.startsWith('bars before'));
const old = [stale, 'OLD', [1, 2]];

/** A chart that shows the bar 1 and not the last one, and starts to load from `next`. */
async function scrolledBack(next: FakeDatafeed, oldest = 1) {
  const t = await shown();
  t.view.oldest = oldest;
  t.loader.reload(next);
  await flush();
  return t;
}

test.each([5, 6, Infinity])(
  'a view inside the first page: replaced as soon as it is there, no older page is asked for (%s)',
  async (oldest) => {
    const t = await shown();
    t.view.oldest = oldest;
    const next = feedOf('NEW', range(5, 7), range(1, 4));
    t.loader.reload(next);
    await flush();
    expect(next.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe']);
    expect(t.seen).toEqual([old, [live, 'NEW', [5, 6, 7]]]);
    expect(t.replaced).toEqual([[1, 2]]);
    expect(vi.getTimerCount()).toBe(1); // that of the subscription
  },
);

test('a view older than the first page: older pages until it is covered, then one replacement', async () => {
  const pages = [deferred(), deferred()];
  const next = feedOf('NEW', range(7, 9), pages[0]!.promise, pages[1]!.promise, range(-2, 0));
  const t = await scrolledBack(next);
  next.emit(bar(9));
  expect(next.calls).toEqual(['resolve AAPL', 'bars latest', 'subscribe', 'bars before 7']);
  pages[0]!.resolve(range(4, 6));
  await flush();
  expect(older(next)).toEqual(['bars before 7', 'bars before 4']);
  // Still the old bars, with what belongs to them.
  expect(t.seen).toEqual([old]);
  expect(t.times()).toEqual([1, 2]);
  expect(t.loader.symbol).toEqual(t.old.info);
  pages[1]!.resolve(range(1, 3));
  await flush();
  expect(t.seen).toEqual([old, [live, 'NEW', [1, 2, 3, 4, 5, 6, 7, 8, 9]]]);
  expect(t.replaced).toEqual([[1, 2]]);
  expect(t.onBars).not.toHaveBeenCalled();
  await tick(60);
  expect(older(next).length).toBe(2);
  expect(t.seen.length).toBe(2);
  // From here on the chart asks for itself.
  t.loader.needOlder();
  await flush();
  expect(t.onBars.mock.calls).toEqual([[0]]);
  expect(t.times()[0]).toBe(-2);
});

test.each([
  ['further back', 6, 1, 3],
  ['a little forward', 1, 4, 1],
  ['to the last bar', 1, Infinity, 1],
])('what is visible is read again after every page: scrolled %s', async (_name, before, after, asked) => {
  const page = deferred();
  const next = feedOf('NEW', range(7, 9), page.promise, range(2, 3), range(1, 1), range(0, 0));
  const t = await scrolledBack(next, before);
  t.view.oldest = after;
  page.resolve(range(4, 6));
  await flush();
  expect(older(next).length).toBe(asked);
  expect(t.seen).toEqual([old, [live, 'NEW', range(asked === 3 ? 1 : 4, 9).map(({ time }) => time)]]);
});

test('history that ends before the view: replaced at once', async () => {
  const next = feedOf('NEW', range(7, 9), range(4, 6), []);
  const t = await scrolledBack(next);
  expect(older(next)).toEqual(['bars before 7', 'bars before 4']);
  expect(t.seen).toEqual([old, [live, 'NEW', [4, 5, 6, 7, 8, 9]]]);
  expect(t.loader.complete).toBe(true);
  expect(vi.getTimerCount()).toBe(1); // that of the subscription
});

test('an older page that fails: replaced at once, reported once, and tried again afterwards', async () => {
  const next = feedOf('NEW', range(7, 9), range(4, 6), new Error('busy'), range(1, 3));
  const t = await scrolledBack(next);
  expect(t.seen).toEqual([old, [live, 'NEW', [4, 5, 6, 7, 8, 9]]]);
  expect(t.errors.map(({ message }) => message)).toEqual(['busy']);
  next.emit(bar(9));
  t.onBars.mockClear();
  // The chart asks for it too, and does not start a second request.
  t.loader.needOlder();
  await tick(0.999);
  expect(older(next).length).toBe(2);
  await tick(0.001);
  expect(older(next)).toEqual(['bars before 7', 'bars before 4', 'bars before 4']);
  expect(t.times()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(t.onBars.mock.calls).toEqual([[0]]);
  expect([t.replaced.length, t.errors.length, vi.getTimerCount()]).toEqual([1, 1, 0]);
});

test('after eight older pages the bars are replaced anyway', async () => {
  const last = deferred();
  const next = feedOf('NEW', range(20, 21), ...[19, 18, 17, 16, 15, 14, 13].map((time) => [bar(time)]), last.promise, [
    bar(11),
  ]);
  const t = await scrolledBack(next);
  // Prices that are repeated or changed are no pages.
  for (let i = 0; i < 9; i++) {
    next.emit(bar(21, i));
  }
  expect(t.seen).toEqual([old]);
  last.resolve([bar(12)]);
  await flush();
  expect(older(next).length).toBe(8);
  expect(t.seen).toEqual([old, [live, 'NEW', range(12, 21).map(({ time }) => time)]]);
  expect(vi.getTimerCount()).toBe(1); // that of the subscription
});

test('3 seconds after the first page the bars are replaced anyway', async () => {
  const pages = [deferred(), deferred(), deferred()];
  const next = feedOf('NEW', ...pages.map(({ promise }) => promise));
  const t = await scrolledBack(next);
  // The wait for the first page does not count.
  await tick(5);
  pages[0]!.resolve(range(7, 9));
  await flush();
  next.emit(bar(9));
  await tick(2);
  pages[1]!.resolve(range(4, 6));
  await tick(0.999);
  expect(t.seen).toEqual([old]);
  await tick(0.001);
  expect(t.seen).toEqual([old, [live, 'NEW', [4, 5, 6, 7, 8, 9]]]);
  // The page that was too slow is still welcome.
  pages[2]!.resolve(range(1, 3));
  await tick(60);
  expect(t.times()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect([t.replaced.length, t.seen.length, older(next).length]).toEqual([1, 2, 2]);
});

test.each(['reload', 'load', 'destroy'] as const)(
  'another %s in the middle: nothing of the first one happens any more',
  async (act) => {
    const page = deferred();
    const first = feedOf('A', range(7, 9), page.promise, range(1, 3));
    const last = feedOf('B', range(7, 9), new Promise(() => {}));
    const t = await scrolledBack(first);
    first.emit(bar(9));
    await tick(2);
    if (act === 'reload') {
      t.loader.reload(last);
    }
    if (act === 'load') {
      t.loader.load('MSFT', '1h', last);
    }
    if (act === 'destroy') {
      t.loader.destroy();
    }
    expect(first.signals.every((signal) => signal.aborted)).toBe(true);
    expect(count(first, 'unsubscribe')).toBe(1);
    expect(vi.getTimerCount()).toBe(act === 'destroy' ? 0 : 1); // the time limit of the next request
    page.resolve(range(4, 6));
    first.emit(bar(9, 11));
    await flush();
    if (act !== 'destroy') {
      last.emit(bar(9));
    }
    await tick(0.999); // The 3 seconds are for the old bars, however often something is loaded behind them.
    // A chart that was cleared has no view to keep.
    const next =
      act === 'load'
        ? [
            [loading, undefined, []],
            [live, 'B', [7, 8, 9]],
          ]
        : act === 'reload'
          ? [old]
          : [];
    expect(t.seen).toEqual([old, ...next]);
    await tick(0.001);
    if (act === 'reload') {
      next.push([live, 'B', [7, 8, 9]]);
    }
    expect(t.seen).toEqual([old, ...next]);
    await tick(50);
    expect(t.seen).toEqual([old, ...next]);
    expect(first.calls.filter((call) => call.startsWith('bars'))).toEqual(['bars latest', 'bars before 7']);
    expect(t.replaced).toEqual(act === 'reload' ? [[1, 2]] : []);
    expect([t.errors, vi.getTimerCount()]).toEqual([[], act === 'reload' ? 1 : 0]); // its older page has not come yet
  },
);

test('no first page: nothing to wait for', async () => {
  const failing = feedOf('NEW', new Error('down'), range(7, 9));
  const failed = await scrolledBack(failing);
  expect(failed.seen).toEqual([old, [{ kind: 'failed', message: 'down' }, 'NEW', []]]);
  // Its bars are the first ones of a chart that is empty by now.
  await tick(1);
  expect(failed.seen.at(-1)).toEqual([live, 'NEW', [7, 8, 9]]);
  expect(older(failing)).toEqual([]);
  const empty = await scrolledBack(feedOf('NEW', []));
  expect(empty.seen).toEqual([old, [{ kind: 'empty' }, 'NEW', []]]);
});

test('live bars that arrive meanwhile are there when the bars are shown', async () => {
  const page = deferred();
  const next = feedOf('NEW', range(4, 6), page.promise);
  const t = await scrolledBack(next);
  next.emit(bar(6, 11));
  next.emit(bar(7, 12));
  next.emit(bar(7, 13));
  expect(t.seen).toEqual([old]);
  page.resolve(range(1, 3));
  await flush();
  expect(t.loader.bars).toEqual([...range(1, 5), bar(6, 11), bar(7, 13)]);
  expect(t.seen).toEqual([old, [live, 'NEW', [1, 2, 3, 4, 5, 6, 7]]]);
  // The view has moved with onReplace already.
  expect(t.onBars).not.toHaveBeenCalled();
});

test('a repair of the new bars meanwhile: the older page is asked for again after it', async () => {
  const page = deferred();
  const next = feedOf('NEW', range(4, 6), new Promise(() => {}), range(5, 9), page.promise);
  const t = await scrolledBack(next);
  // Bars are missing before this one, and a loader has one history request at a time.
  next.emit(bar(9));
  await flush();
  expect(older(next)).toEqual(['bars before 4', 'bars before 4']);
  expect(t.seen).toEqual([old]);
  page.resolve(range(1, 3));
  await flush();
  expect(t.seen).toEqual([old, [live, 'NEW', [1, 2, 3, 4, 5, 6, 7, 8, 9]]]);
});

test('new bars that are not live when they are shown say so', async () => {
  const page = deferred();
  const next = feedOf('NEW', range(4, 6), page.promise);
  const t = await scrolledBack(next);
  next.disconnect();
  page.resolve(range(1, 3));
  await flush();
  expect(t.seen).toEqual([old, [stale, 'NEW', [1, 2, 3, 4, 5, 6]]]);
});

test('an error that is not about an older page does not cost the place', async () => {
  const page = deferred();
  const next = feedOf('NEW', range(4, 6), page.promise);
  const t = await scrolledBack(next);
  next.emit({ ...bar(6), high: NaN });
  expect(t.errors.map(({ code }) => code)).toEqual(['invalid-data']);
  expect(t.seen).toEqual([old]);
  page.resolve(range(1, 3));
  await flush();
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [1, 2, 3, 4, 5, 6]]);
});

test('a subscription that throws does not cost the place either', async () => {
  const page = deferred();
  const next = feedOf('NEW', range(4, 6), page.promise, range(5, 7));
  vi.spyOn(next, 'subscribeBars').mockImplementationOnce(() => {
    throw new Error('no socket');
  });
  const t = await scrolledBack(next);
  expect(t.errors.map(({ message }) => message)).toEqual(['no socket']);
  expect(t.seen).toEqual([old]);
  page.resolve(range(1, 3));
  await flush();
  expect(t.seen).toEqual([old, [stale, 'NEW', [1, 2, 3, 4, 5, 6]]]);
  await tick(1);
  expect(t.seen.at(-1)).toEqual([live, 'NEW', [1, 2, 3, 4, 5, 6, 7]]);
});

test('a host that answers every error with a reload gets the new bars, although no older page can be had', async () => {
  const t = await shown();
  t.view.oldest = 1;
  // As in the chart, which goes to the last bar then.
  t.react.onReplace = () => {
    t.view.oldest = Infinity;
  };
  const reload = () => t.loader.reload(feedOf('NEW', range(7, 9), new Error('no older history')));
  t.react.onError = () => {
    // Without a limit, a loader that never shows the bars would hang the test.
    if (t.errors.length < 50) {
      reload();
    }
  };
  reload();
  await flush();
  const bars = ['NEW', [7, 8, 9]];
  expect(t.seen).toEqual([old, [live, ...bars], [stale, ...bars], [live, ...bars]]);
  expect(t.errors.length).toBe(1);
});

test('reloads that come faster than history cannot keep the old bars on the screen', async () => {
  const t = await shown();
  t.view.oldest = 1;
  for (let seconds = 0; seconds < 40; seconds += 2) {
    const next = feedOf('NEW', range(7, 9), new Promise(() => {}));
    t.loader.reload(next);
    await flush();
    next.emit(bar(9));
    await tick(2);
  }
  expect(t.replaced.length).toBe(10);
});

test('another symbol starts anew: the 3 seconds of a reload before it are forgotten', async () => {
  const t = await scrolledBack(feedOf('A', range(7, 9), new Promise(() => {})));
  t.loader.load('MSFT', '1m', feedOf('B', range(3, 5)));
  await tick(4);
  t.seen.length = 0;
  t.loader.reload(feedOf('C', range(3, 5), range(1, 2)));
  await flush();
  expect(t.seen).toEqual([
    [stale, 'B', [3, 4, 5]],
    [live, 'C', [1, 2, 3, 4, 5]],
  ]);
});

test('a host that reloads after every error gets new bars, although no subscription works', async () => {
  const t = await shown();
  t.view.oldest = 1;
  const reload = () => {
    const next = feedOf('NEW', new Promise((done) => setTimeout(done, 100, range(7, 9))), new Promise(() => {}));
    vi.spyOn(next, 'subscribeBars').mockImplementation(() => {
      throw new Error('no socket');
    });
    t.loader.reload(next);
  };
  t.react.onError = reload;
  reload();
  await tick(7);
  expect(t.replaced.length).toBeGreaterThanOrEqual(2);
});

type Host = Awaited<ReturnType<typeof shown>>;
const fails = (next: FakeDatafeed) => void (next.pages[1] = new Error('busy'));

/** Where the host can act, what was shown until then, and whether it hears of an older page that failed. */
const moments: [string, (t: Host, next: FakeDatafeed, act: () => void) => void, 'OLD' | 'NEW', string[]][] = [
  [
    'getBars for an older page',
    (_t, next, act) => {
      const original = next.getBars.bind(next);
      vi.spyOn(next, 'getBars').mockImplementation((request, signal) => {
        if (request.before !== undefined) {
          act();
        }
        return original(request, signal);
      });
    },
    'OLD',
    [],
  ],
  // The bars first, as in a loader: the host knows what the chart shows when it hears of the error.
  [
    'onError for an older page',
    (t, next, act) => {
      fails(next);
      t.react.onError = act;
    },
    'NEW',
    ['busy'],
  ],
  // Its answer has made the error an old one.
  [
    'the report after an older page that failed',
    (t, next, act) => {
      fails(next);
      t.react.onState = ({ kind }) => {
        if (kind === 'ready' && t.loader.symbol?.id === 'NEW') {
          act();
        }
      };
    },
    'NEW',
    [],
  ],
];

test.each(moments)('reload, load and destroy inside %s win', async (_name, prepare, shownThen, errors) => {
  for (const act of ['reload', 'load', 'destroy'] as const) {
    const t = await shown();
    t.view.oldest = 1;
    const next = feedOf('NEW', range(7, 9), range(1, 6));
    const last = feedOf('LAST', range(1, 3));
    prepare(t, next, () => {
      t.react.onState = () => {};
      if (act === 'reload') {
        t.loader.reload(last);
      }
      if (act === 'load') {
        t.loader.load('MSFT', '1h', last);
      }
      if (act === 'destroy') {
        t.loader.destroy();
      }
    });
    t.loader.reload(next);
    await flush();
    if (act !== 'destroy') {
      last.emit(bar(3));
    }
    await tick(60);
    const bars = ['NEW', [7, 8, 9]];
    const isNew = shownThen === 'NEW';
    const ending = [live, 'LAST', [1, 2, 3]];
    const after = {
      reload: [isNew ? [stale, ...bars] : old, ending],
      load: [[loading, undefined, []], ending],
      destroy: [],
    };
    expect(t.seen, act).toEqual([old, ...(isNew ? [[live, ...bars]] : []), ...after[act]]);
    expect(
      t.errors.map(({ message }) => message),
      act,
    ).toEqual(errors);
    expect(count(next, 'subscribe') - count(next, 'unsubscribe')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  }
});
