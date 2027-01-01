import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { bar } from '../../helpers/bars.ts';
import { deferred, flush, range, tick } from '../../helpers/loader-setup.ts';
import { others, owner } from '../../helpers/other-setup.ts';
import { count, feedOf } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** SPX from a feed of its own. It waits for `load`. */
function waiting(...pages: FakeDatafeed['pages']) {
  const feed = feedOf('SPX', ...pages);
  // Else it would ask for the newest page once more after a second, in the middle of a test.
  feed.trades = true;
  const t = others(feedOf('AAPL'));
  const symbol = t.all.load(owner('compare'), 'SPX', feed);
  return { ...t, feed, symbol, times: () => symbol.bars.map(({ time }) => time) };
}

async function loaded(...pages: FakeDatafeed['pages']) {
  const t = waiting(...pages);
  t.symbol.load('1m');
  await flush();
  return t;
}

test('nothing is asked before load', async () => {
  const { feed, symbol } = waiting(range(1, 2));
  await flush();
  expect(feed.calls).toEqual([]);
  expect(symbol).toMatchObject({
    name: 'SPX',
    status: 'loading',
    bars: [],
    live: false,
    missing: 'loading',
    info: null,
    message: null,
  });
  expect(symbol.bars).toBe(symbol.bars);
});

test('its bars are frozen, and one list until a bar changes', async () => {
  const { feed, symbol, changed } = await loaded(range(1, 2));
  expect(symbol).toMatchObject({ status: 'ready', live: true, missing: null, info: { id: 'SPX' } });
  const { bars } = symbol;
  expect(symbol.bars).toBe(bars);
  expect(Object.isFrozen(bars)).toBe(true);
  changed.length = 0;
  feed.emit(bar(2, 11));
  expect(changed).toEqual(['compare']);
  expect(symbol.bars).not.toBe(bars);
  expect([bars.at(-1)!.close, symbol.bars.at(-1)!.close]).toEqual([10, 11]);
});

test('held: a price, a reload and remove change nothing before letGo', async () => {
  for (const act of ['price', 'reload', 'remove'] as const) {
    const { feed, symbol } = await loaded(range(1, 2));
    const { bars } = symbol;
    symbol.hold();
    if (act === 'price') {
      feed.emit(bar(3));
    } else {
      symbol[act]();
    }
    expect(symbol).toMatchObject({ status: 'ready', live: true, missing: null });
    expect(symbol.bars).toBe(bars);
    expect(symbol.reaches(1)).toBe(true);
    symbol.letGo();
    if (act === 'price') {
      expect(symbol.bars).toHaveLength(3);
    } else {
      expect(symbol.live).toBe(false);
    }
  }
});

test('another interval: empty at once, nothing of the old one arrives', async () => {
  const page = deferred();
  const { feed, symbol, changed } = await loaded(range(1, 2), page.promise, range(60, 61));
  symbol.need(0, 0); // the page of the old interval is on its way
  symbol.clear();
  expect(symbol).toMatchObject({ bars: [], status: 'loading', live: false, message: null, info: { id: 'SPX' } });
  changed.length = 0;
  feed.emit(bar(3));
  page.resolve(range(-3, 0));
  await flush();
  feed.disconnect();
  expect([symbol.bars, symbol.status, changed]).toEqual([[], 'loading', []]);
  symbol.load('1h');
  await flush();
  expect(symbol.bars).toHaveLength(2);
  // It knows the symbol still.
  expect(count(feed, 'resolve SPX')).toBe(1);
  expect(feed.calls.slice(-3)).toEqual(['unsubscribe', 'bars latest', 'subscribe']);
});

test('a page that is missing', async () => {
  const { feed, symbol, changed } = await loaded(range(10, 12), new Error('no'), range(4, 9));
  expect(symbol.missing).toBe(null);
  symbol.need(8, 5);
  symbol.need(8, 5);
  expect(symbol.missing).toBe('loading');
  expect(count(feed, 'bars before 10')).toBe(1);
  await flush();
  expect(symbol.missing).toBe('failed');
  await tick(0.5);
  symbol.need(8, 5);
  expect(symbol.missing).toBe('failed');
  await tick(0.5);
  expect(symbol.missing).toBe(null);
  changed.length = 0;
  symbol.need(8, 5);
  expect([count(feed, 'bars before 4'), changed]).toEqual([0, []]);
});

test('only the older page fails: changed is told', async () => {
  const { symbol, changed, errors } = await loaded(range(10, 12), new Error('no'));
  symbol.need(8, 5);
  changed.length = 0;
  await flush();
  expect([changed, symbol.missing, symbol.status, errors.length]).toEqual([['compare'], 'failed', 'ready', 1]);
});

test('clear forgets what was needed', async () => {
  const { feed, symbol } = await loaded(range(3, 12), range(10, 12));
  symbol.need(8, 5);
  symbol.clear();
  symbol.load('1h');
  await flush();
  expect([symbol.missing, feed.calls.filter((call) => call.startsWith('bars before'))]).toEqual([null, []]);
});

test('the page after a failure begins later than the view', async () => {
  const { feed, symbol } = await loaded(range(10, 12), new Error('no'), range(9, 9), range(1, 8));
  symbol.need(5, 5);
  await flush();
  await tick(1);
  expect(symbol.missing).toBe('loading');
  symbol.need(5, 5);
  await flush();
  expect([symbol.missing, count(feed, 'bars before 9')]).toEqual([null, 1]);
});

test('no older bars: nothing is missing', async () => {
  const { symbol } = await loaded(range(10, 12), []);
  symbol.need(1, 1);
  await flush();
  expect([symbol.missing, symbol.reaches(1)]).toEqual([null, true]);
});

test('without any bar it reaches everything, but not while it loads or after a failure', async () => {
  const { symbol } = waiting([]);
  expect(symbol.reaches(1)).toBe(false);
  symbol.load('1m');
  await flush();
  expect([symbol.status, symbol.reaches(1), symbol.missing]).toEqual(['empty', true, null]);
  const failed = await loaded(new Error('no'));
  expect([failed.symbol.status, failed.symbol.reaches(1), failed.symbol.missing]).toEqual(['failed', false, null]);
});

test('missingAt says it for a view that nobody has asked for yet', async () => {
  const { symbol } = await loaded(range(10, 12));
  expect([symbol.missing, symbol.missingAt(8), symbol.missingAt(10)]).toEqual([null, 'loading', null]);
});

test('a week is reached by its days', async () => {
  const { symbol } = waiting([bar(Date.parse('2026-03-03')), bar(Date.parse('2026-03-10'))]);
  symbol.load('1W');
  await flush();
  expect(symbol.status).toBe('failed'); // the feed has no weeks
  const weekly = waiting([bar(Date.parse('2026-03-03')), bar(Date.parse('2026-03-10'))]);
  weekly.feed.info.intervals = ['1W'];
  weekly.symbol.load('1W');
  await flush();
  expect(['2026-03-02', '2026-02-23'].map((day) => weekly.symbol.reaches(Date.parse(day)))).toEqual([true, false]);
});

test('reload shows its bars when they reach the view', async () => {
  const { symbol, times } = await loaded(range(3, 12), range(8, 12), range(3, 7));
  symbol.need(4, 4);
  const { bars } = symbol;
  symbol.reload();
  expect([symbol.bars === bars, symbol.live, symbol.status]).toEqual([true, false, 'ready']);
  await flush();
  expect([symbol.bars === bars, symbol.live, times()]).toEqual([false, true, range(3, 12).map(({ time }) => time)]);
});

test('reload of one that has failed starts over', async () => {
  const { symbol, feed } = await loaded(new Error('Unknown symbol'), range(1, 2));
  expect([symbol.status, symbol.message]).toEqual(['failed', 'Unknown symbol']);
  symbol.reload();
  expect([symbol.status, symbol.message]).toEqual(['loading', null]);
  await flush();
  expect([symbol.status, count(feed, 'resolve SPX')]).toEqual(['ready', 2]);
});

test('a reload while it waits is for later, and anew', async () => {
  const { symbol, feed } = await loaded(range(1, 2), range(3, 4));
  const other = feedOf('NEW', range(5, 6));
  symbol.clear();
  symbol.reload(other);
  await flush();
  expect([other.calls, symbol.datafeed === other]).toEqual([[], true]);
  symbol.load('1h');
  await flush();
  expect([other.calls, symbol.info!.id]).toEqual([['resolve SPX', 'bars latest', 'subscribe'], 'NEW']);
  const again = await loaded(range(1, 2), range(3, 4));
  again.symbol.clear();
  again.symbol.reload();
  again.symbol.load('1h');
  await flush();
  expect(count(again.feed, 'resolve SPX')).toBe(2);
  expect(feed.calls.at(-1)).toBe('unsubscribe');
});

test('remove', async () => {
  const page = deferred();
  const { symbol, feed, changed } = await loaded(range(10, 12), page.promise);
  symbol.need(1, 1);
  changed.length = 0;
  symbol.remove();
  symbol.remove();
  expect(changed).toEqual(['compare']);
  expect(feed.calls.at(-1)).toBe('unsubscribe');
  const { length } = feed.calls;
  page.resolve(range(1, 9));
  feed.emit(bar(13));
  symbol.reload();
  symbol.load('1h');
  symbol.need(1, 1);
  await flush();
  expect([feed.calls.length, changed]).toEqual([length, ['compare']]);
  expect(symbol).toMatchObject({ bars: [], status: 'empty', live: false, missing: null, message: null });
});

test('format, reload and remove without their object', async () => {
  const { symbol, feed, language } = waiting(range(1, 2), range(1, 2));
  feed.info.tickSize = 0.00001;
  language.current = { locale: 'pl' };
  symbol.load('1m');
  await flush();
  const { format, reload, remove } = symbol;
  expect(format(1.08432)).toBe('1,08432');
  reload();
  await flush();
  expect(count(feed, 'bars latest')).toBe(2);
  remove();
  expect(symbol.status).toBe('empty');
});

test('an error has its code, its symbol and its module', async () => {
  const { errors, symbol, language } = waiting(new Error('No connection'));
  language.current = { texts: { 'No connection': 'Brak połączenia' } };
  symbol.load('1m');
  await flush();
  expect(errors).toMatchObject([
    { code: 'datafeed', message: 'SPX: No connection', module: 'compare', cause: { message: 'No connection' } },
  ]);
  expect(symbol.message).toBe('Brak połączenia');
});

test('currency', async () => {
  const known = async (currency: unknown) => {
    const { symbol, feed, errors } = waiting(range(1, 2));
    Object.assign(feed.info, { currency });
    symbol.load('1m');
    await flush();
    expect(errors).toEqual([]);
    return 'currency' in symbol.info! ? symbol.info.currency : 'none';
  };
  expect([await known('JPY'), await known(''), await known(5)]).toEqual(['JPY', 'none', 'none']);
});

test('one that failed with a symbol it knew forgets that once it is tried again elsewhere', async () => {
  const { symbol } = await loaded(new Error('no'));
  expect(symbol.info).toMatchObject({ id: 'SPX' });
  symbol.reload(feedOf('NEW', range(1, 2)));
  expect([symbol.status, symbol.info]).toEqual(['loading', null]);
  await flush();
  expect(symbol.info).toMatchObject({ id: 'NEW' });
});

test('what the chart has let go goes here too, once it is much, and loads again when the chart goes back', async () => {
  const { feed, symbol, times } = await loaded(range(0, 9999), range(-2, -1), range(0, 5999));
  symbol.need(8000, 7000, 4999);
  expect(times()).toHaveLength(10_000);
  symbol.need(8000, 7000, 6000);
  expect([times()[0], symbol.missing, symbol.live]).toEqual([6000, null, true]);
  feed.pages = [range(0, 5999)];
  symbol.need(5500, 5000, 5000);
  await flush();
  expect(times()).toHaveLength(10_000);
  symbol.need(8000, 5000, 9000); // what is asked for stays, whatever the chart has
  expect(times()[0]).toBe(5000);
});
