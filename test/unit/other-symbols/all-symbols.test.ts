import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import { bar } from '../../helpers/bars.ts';
import type { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { flush, range } from '../../helpers/loader-setup.ts';
import { logOf, others, owner } from '../../helpers/other-setup.ts';
import { count, feedOf } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Asked for as often as it likes, the feed always has these prices. */
function steady(id: string, close: number): FakeDatafeed {
  const feed = feedOf(id);
  const { getBars } = feed;
  feed.getBars = (request, signal) => {
    feed.pages = request.before === undefined ? [[bar(1, close), bar(2, close)]] : [];
    return getBars.call(feed, request, signal);
  };
  return feed;
}

/** All four bars of the chart are in view. */
const picture = { view: { barWidth: 8, rightOffset: 0 }, width: 32, visible: { from: 0, to: 3 } } as FrameLayout;

const OLD = 50;
const NEW = 912;

/** ABC follows the datafeed of a chart that has its bars, and IDX has one of its own. */
async function settled(isSettled = true) {
  const old = steady('OLD', OLD);
  const own = steady('IDX', 1);
  const t = others(old);
  const abc = t.all.load(owner('compare'), 'ABC');
  const idx = t.all.load(owner('index'), 'IDX', own);
  t.all.begin(isSettled);
  await flush();
  expect([abc.bars.at(-1)!.close, idx.bars.at(-1)!.close]).toEqual([OLD, 1]);
  own.calls.length = old.calls.length = 0;
  t.changed.length = 0;
  return { ...t, old, own, abc, idx, next: steady('NEW', NEW), close: () => abc.bars.at(-1)?.close };
}

test('the main symbol first, and another one that is loaded later begins at once', async () => {
  const [spx, ndx, dax] = [steady('SPX', 1), steady('NDX', 1), steady('DAX', 1)];
  const log = logOf({ SPX: spx, NDX: ndx, DAX: dax });
  const { all } = others(feedOf('AAPL'));
  all.load(owner('a'), 'SPX', spx);
  all.load(owner('b'), 'NDX', ndx);
  await flush();
  expect(log).toEqual([]);
  all.begin(true);
  expect(log).toEqual(['SPX: resolve SPX', 'NDX: resolve NDX']);
  all.load(owner('a'), 'DAX', dax);
  expect(log.at(-1)).toBe('DAX: resolve DAX');
});

test('they also begin when the main symbol has failed', async () => {
  const { all, main } = others(steady('AAPL', 1));
  const symbol = all.load(owner('a'), 'SPX');
  all.begin(false);
  await flush();
  expect([symbol.status, symbol.datafeed === main.datafeed]).toEqual(['ready', true]);
});

test('another interval: after wait() all are empty, none asks before begin', async () => {
  const { all, main, abc, idx, old, own } = await settled();
  main.interval = '1h';
  all.wait();
  await flush();
  expect([abc.bars, idx.bars, abc.status, idx.status]).toEqual([[], [], 'loading', 'loading']);
  expect([old.calls, own.calls]).toEqual([[], []]);
  all.begin(true);
  await flush();
  expect([abc.bars.length, idx.bars.length]).toEqual([2, 2]);
  expect(old.calls).toEqual(['unsubscribe', 'bars latest', 'subscribe']);
});

test('another main symbol: what is there stays, bars and subscription', async () => {
  const { all, main, abc, old, own, errors, changed } = await settled();
  const { bars } = abc;
  main.symbol = 'MSFT';
  all.wait();
  all.begin(true);
  await flush();
  expect([abc.bars === bars, old.calls, own.calls, errors, changed]).toEqual([true, [], [], [], []]);
});

test('reload(): all that have loaded at once, one that waits after begin, with its own resolve', async () => {
  const { all, main, old, own, abc } = await settled();
  all.reload();
  expect([count(old, 'resolve ABC'), count(own, 'resolve IDX'), abc.live, abc.bars.length]).toEqual([1, 1, false, 2]);
  await flush();
  main.interval = '1h';
  all.wait();
  all.reload();
  expect(count(old, 'resolve ABC')).toBe(1);
  all.begin(true);
  expect([count(old, 'resolve ABC'), count(own, 'resolve IDX')]).toEqual([2, 2]);
});

test('a new login', async () => {
  const { all, main, abc, idx, own, next, close, errors } = await settled();
  main.datafeed = next;
  all.follow();
  expect([close(), abc.live, idx.live, own.calls]).toEqual([OLD, false, true, []]);
  await flush();
  all.begin(true);
  await flush();
  expect([close(), abc.live, own.calls, errors, count(next, 'bars latest')]).toEqual([NEW, true, [], [], 1]);
});

test('another interval and another datafeed at once: a login', async () => {
  const { all, main, old, next, close, errors } = await settled();
  Object.assign(main, { interval: '1h', datafeed: next });
  all.wait();
  all.begin(true);
  await flush();
  expect([close(), errors, count(old, 'bars latest'), next.calls]).toEqual([
    NEW,
    [],
    0,
    ['resolve ABC', 'bars latest', 'subscribe'],
  ]);
});

type Chart = Awaited<ReturnType<typeof settled>>;
const symbolOf = ({ main, all }: Chart) => {
  main.symbol = 'MSFT';
  all.wait();
};
const datafeedOf = ({ main, all, next }: Chart) => {
  main.datafeed = next;
  all.follow();
};
const together = (t: Chart) => {
  t.main.datafeed = t.next;
  symbolOf(t);
};

test.each([
  ['together', [together]],
  ['the symbol first', [symbolOf, datafeedOf]],
  ['the datafeed first', [datafeedOf, symbolOf]],
] as const)('symbol and datafeed: %s. They show no prices, and it is reported', async (_name, steps) => {
  const t = await settled();
  const { all, errors, old, next, abc } = t;
  all.load(t.idx.owner, 'DAX');
  all.load(abc.owner, 'NDX');
  await flush();
  for (const step of steps) {
    step(t);
  }
  await flush();
  expect(errors).toEqual([]);
  all.begin(true);
  await flush();
  expect([abc.bars, abc.live, abc.datafeed === old, count(next, 'subscribe')]).toEqual([[], false, true, 0]);
  expect(abc).toMatchObject({ status: 'failed', message: 'Not from the data source of the chart', missing: null });
  const text = 'The datafeed and the symbol of the chart changed together';
  const why =
    'can be something else at the new one, so they show no prices until they load again. Load them with a datafeed of their own.';
  expect(errors.map(({ code, module, message }) => [code, module, message])).toEqual([
    ['module-error', 'compare', `${text}. ABC, NDX ${why}`],
    ['module-error', 'index', `${text}. DAX ${why}`],
  ]);
  // A login after that no longer moves them.
  t.main.datafeed = steady('NEXT', 7);
  all.follow();
  all.begin(true);
  await flush();
  expect([abc.status, errors.length]).toEqual(['failed', 2]);
});

test('left behind, and loaded again: nothing of the old datafeed on the way, and it follows the chart as before', async () => {
  const t = await settled();
  const { all, abc, main, next } = t;
  together(t);
  all.begin(true);
  await flush();
  abc.reload();
  expect([abc.status, abc.bars, abc.info]).toEqual(['loading', [], null]);
  await flush();
  expect([t.close(), abc.live, abc.message, count(t.old, 'unsubscribe')]).toEqual([NEW, true, null, 1]);
  const login = (main.datafeed = steady('LOGIN', 7));
  all.follow();
  all.begin(true);
  await flush();
  expect([t.close(), count(login, 'subscribe'), count(next, 'unsubscribe')]).toEqual([7, 1, 1]);
  // And the next time it is left behind again.
  Object.assign(main, { symbol: 'IBM', datafeed: next });
  all.wait();
  all.begin(true);
  await flush();
  expect([abc.status, t.errors.length]).toEqual(['failed', 2]);
});

test('loaded again while the main symbol has failed: it stays with the new datafeed', async () => {
  const t = await settled();
  together(t);
  t.all.begin(false);
  expect(t.abc.status).toBe('failed');
  t.abc.reload();
  t.all.begin(true);
  await flush();
  expect([t.close(), t.errors.length]).toEqual([NEW, 1]);
});

test('left behind, and given a datafeed of its own: nothing of the old one on the way', async () => {
  const t = await settled();
  together(t);
  t.all.begin(true);
  t.abc.reload(steady('OWN', 3));
  expect([t.abc.status, t.abc.bars]).toEqual(['loading', []]);
  await flush();
  expect([t.close(), t.abc.follows]).toEqual([3, false]);
});

test('the chart goes back to the datafeed before: those that were left behind are there again, and follow', async () => {
  const t = await settled();
  const { all, abc, main, old } = t;
  together(t);
  all.begin(true);
  await flush();
  old.emit(bar(2, 51));
  Object.assign(main, { symbol: 'AAPL', datafeed: old });
  all.wait();
  all.begin(true);
  expect([t.close(), abc.live, count(old, 'bars latest'), t.errors.length]).toEqual([51, true, 0, 1]);
  main.datafeed = steady('LOGIN', 7);
  all.follow();
  await flush();
  expect(t.close()).toBe(7);
});

test('back at the datafeed before, while the prices of the other one were already there: none of them is seen', async () => {
  const t = await settled();
  const { all, abc, main, old } = t;
  datafeedOf(t);
  await flush();
  expect(t.close()).toBe(NEW);
  symbolOf(t);
  all.begin(true);
  Object.assign(main, { symbol: 'AAPL', datafeed: old });
  all.wait();
  all.begin(true);
  expect([abc.status, abc.bars]).toEqual(['loading', []]);
  await flush();
  expect([t.close(), abc.live]).toEqual([OLD, true]);
});

test('one that was loaded after the change has the new datafeed, and follows', async () => {
  const t = await settled();
  together(t);
  const late = t.all.load(owner('late'), 'ABC');
  t.all.begin(true);
  await flush();
  expect([late.bars.at(-1)!.close, late.follows, t.abc.status, t.errors.length]).toEqual([NEW, true, 'failed', 1]);
});

test('one that was loaded after the main symbol had its bars is left behind too', async () => {
  const t = await settled();
  const late = t.all.load(owner('late'), 'ABC');
  await flush();
  together(t);
  t.all.begin(true);
  await flush();
  expect([late.bars, late.status]).toEqual([[], 'failed']);
});

test('nothing has settled yet: any other datafeed is a login', async () => {
  const t = await settled(false);
  together(t);
  t.all.begin(false);
  await flush();
  expect([t.close(), t.errors]).toEqual([NEW, []]);
});

test('ACME has settled, GONE fails, then another datafeed: they are left behind, and it is reported', async () => {
  const t = await settled();
  symbolOf(t);
  t.all.begin(false);
  datafeedOf(t);
  t.all.begin(true);
  await flush();
  expect([t.abc.status, t.errors.length]).toEqual(['failed', 1]);
});

test('begin(false), and then begin(true) of the same load: settled', async () => {
  const t = await settled();
  symbolOf(t);
  t.all.begin(false);
  t.all.begin(true);
  datafeedOf(t);
  t.all.begin(true);
  await flush();
  expect([t.close(), t.errors]).toEqual([NEW, []]);
});

test('one that got a datafeed from its module follows no more', async () => {
  const t = await settled();
  const own = steady('OWN', 3);
  t.abc.reload(own);
  await flush();
  datafeedOf(t);
  t.all.begin(true);
  await flush();
  expect([t.close(), t.next.calls]).toEqual([3, []]);
});

test('a datafeed that changes the chart while they begin: the others wait on', async () => {
  const { all, main } = others(steady('AAPL', 1));
  const [first, second] = [steady('SPX', 1), steady('NDX', 1)];
  const { resolveSymbol } = first;
  first.resolveSymbol = (...args) => {
    main.interval = '1h';
    all.wait();
    return resolveSymbol.apply(first, args);
  };
  all.load(owner('a'), 'SPX', first);
  const ndx = all.load(owner('a'), 'NDX', second);
  all.begin(true);
  expect([second.calls, ndx.status]).toEqual([[], 'loading']);
});

test('100 times load and remove', async () => {
  const feed = steady('SPX', 1);
  const { all } = others(steady('AAPL', 1));
  all.begin(true);
  for (let i = 0; i < 100; i++) {
    const symbol = all.load(owner('a'), 'SPX', feed);
    if (i % 2) {
      await flush();
    }
    symbol.remove();
  }
  await flush();
  expect([count(feed, 'subscribe'), count(feed, 'unsubscribe')]).toEqual([50, 50]);
  const { length } = feed.calls;
  all.wait();
  all.begin(true);
  all.reload();
  all.drawn(picture, range(0, 3));
  await flush();
  expect(feed.calls).toHaveLength(length);
});

test('a frame holds all of them, also when it throws, and a frame inside of it holds nothing anew', async () => {
  const { all, abc, old } = await settled();
  old.emit(bar(2, 51));
  all.during(() => {
    old.emit(bar(2, 52));
    all.during(() => expect(abc.bars.at(-1)!.close).toBe(51));
    expect(abc.bars.at(-1)!.close).toBe(51);
  });
  expect(abc.bars.at(-1)!.close).toBe(52);
  expect(() =>
    all.during(() => {
      throw new Error('frame');
    }),
  ).toThrow('frame');
  old.emit(bar(2, 53));
  expect(abc.bars.at(-1)!.close).toBe(53);
});

test('a picture that begins before their bars: each is asked for older ones', async () => {
  const { all, old, own } = await settled();
  all.drawn(picture, range(0, 3));
  expect([count(old, 'bars before 1'), count(own, 'bars before 1')]).toEqual([1, 1]);
});

test('destroy: nothing asks, reports or tells any more', async () => {
  const t = await settled();
  const { length } = t.old.calls;
  t.all.destroy();
  t.all.wait();
  t.all.begin(true);
  t.abc.reload();
  t.abc.remove();
  t.all.drawn(picture, range(0, 3));
  t.old.emit(bar(3));
  await flush();
  expect(t.old.calls.slice(length)).toEqual(['unsubscribe']);
  expect([t.changed, t.errors]).toEqual([[], []]);
});

test('a layer that needs bars before the first visible one has them asked for', async () => {
  const old = feedOf('OLD', range(5, 9));
  const t = others(old);
  const index = owner('index');
  t.all.load(index, 'ABC');
  t.all.begin(true);
  await flush();
  const near = { view: { barWidth: 8, rightOffset: 0 }, width: 8, visible: { from: 8, to: 8 } } as FrameLayout;
  t.all.drawn(near, range(0, 8));
  expect(count(old, 'bars before 5')).toBe(0);
  index.layers().push({ draw() {} }, { draw() {}, history: 6 }, { draw() {}, history: 1 });
  t.all.drawn(near, range(0, 8));
  expect(count(old, 'bars before 5')).toBe(1);
});
