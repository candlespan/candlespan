import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildFeed } from '../../../src/building/built-feed.ts';
import { parseSession } from '../../../src/tradingview/session.ts';
import { warnOnce } from '../../../src/building/warn-once.ts';
import type { Bar } from '../../../src/types.ts';
import { ASKED, at, built, setup, TEN, upTo } from '../../helpers/built-setup.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';
import { deferred } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

test('every live bar rebuilds the whole open bar, with the small bars from history', async () => {
  const t = await setup().chart([at(0, 5), at(1, 20), at(2), at(3), at(4)]);
  t.source.onBar(at(4, 11));
  t.source.onBar(at(5, 12));
  t.source.onBar(at(5, 4));
  expect(t.take()).toEqual([built(0, 5, 20, 5, 11), built(0, 5, 20, 5, 12), built(0, 5, 20, 4, 4)]);
});

test('a new bar starts with its first small bar', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14, 11));
  t.source.onBar(at(16, 12)); // no trade at 10:15
  t.source.onBar(at(17, 13));
  expect(t.take()).toEqual([built(0, 10, 11, 10, 11), built(15, 12, 12, 12, 12), built(15, 12, 13, 12, 13)]);
});

test('a first live bar newer than the last loaded one asks for a repair instead', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5, 12)); // the last state of 10:04 may have been missed
  expect(t.take()).toEqual(ASKED);
  t.source.onBar(at(6, 13));
  expect(t.take()).toEqual([]); // asked once
  expect(await t.load([...upTo(3), at(4, 30), at(5, 11)])).toEqual([built(0, 10, 30, 10, 13)]);
  t.source.onBar(at(6, 14));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 13), built(0, 10, 30, 10, 14)]);
});

test('without history for the open bar it asks for a repair', async () => {
  const t = await setup().chart([]);
  t.source.onBar(at(5));
  expect(t.take()).toEqual(ASKED);
  expect(await t.load([at(4, 9), at(5)])).toEqual([built(0, 9, 10, 9, 10)]);
});

test('the first trade of a market is shown, also when its history is still empty', async () => {
  const t = await setup().chart([]);
  t.source.onBar(at(5, 12));
  expect(await t.load([])).toEqual([built(0, 12, 12, 12, 12)]);
});

test('older history before the subscription does not take the place of the open bar', async () => {
  const t = await setup().chart(upTo(4));
  await t.load([at(-30), at(-29)], undefined, at(0).time);
  t.unsubscribe();
  t.subscribe();
  t.feed.emit(at(4, 11));
  expect(t.take()).toEqual([built(0, 10, 11, 10, 11)]);
});

test('a market without any bar yet starts with its first live bar', async () => {
  const t = await setup().chart([]);
  t.source.onDisconnect();
  t.source.onReconnect();
  for (let i = 0; i < 2; i++) {
    expect(await t.load([])).toEqual([]);
  }
  t.source.onBar(at(5, 12));
  expect(t.take()).toEqual([...ASKED, built(0, 12, 12, 12, 12)]);
});

test('a subscription without a history request for the same symbol object and interval is refused', async () => {
  const feed = new FakeDatafeed();
  const datafeed = buildFeed(feed, '1m', parseSession('24x7', undefined, 'Etc/UTC'), warnOnce());
  const handlers = { onBar: vi.fn(), onDisconnect: vi.fn(), onReconnect: vi.fn() };
  const symbol = { ...feed.info };
  await datafeed.getBars({ symbol, interval: '15m', limit: 1000 }, new AbortController().signal);
  const same = 'the same SymbolInfo object';
  expect(() => datafeed.subscribeBars({ symbol: { ...symbol }, interval: '15m' }, handlers)).toThrow(same);
  expect(() => datafeed.subscribeBars({ symbol, interval: '30m' }, handlers)).toThrow(same);
  expect(feed.calls).not.toContain('subscribe');
  datafeed.subscribeBars({ symbol, interval: '15m' }, handlers);
  expect(feed.calls).toContain('subscribe');
});

test('a whole open bar goes on during a reload, and the page has the same bars', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4, 11));
  t.take();
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(4, 12));
  t.source.onBar(at(5, 3));
  t.source.onBar(at(16, 7));
  expect(t.take()).toEqual([built(0, 10, 12, 10, 12), built(0, 10, 12, 3, 3), built(15, 7, 7, 7, 7)]);
  page.resolve([...upTo(3), at(4, 11)]);
  expect(await reload).toEqual([built(0, 10, 12, 3, 3), built(15, 7, 7, 7, 7)]);
  expect(t.take()).toEqual([]);
  t.source.onBar(at(17, 8));
  expect(t.take()).toEqual([built(15, 7, 8, 7, 8)]);
});

test('live bars after a gap go into the page, and what they make is emitted once with it', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(6, 12));
  expect(t.take()).toEqual(ASKED);
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(6, 14));
  t.source.onBar(at(16, 7));
  expect(t.take()).toEqual([]);
  page.resolve([...upTo(4), at(5, 3), at(6, 12)]);
  expect(await reload).toEqual([built(0, 10, 14, 3, 14), built(15, 7, 7, 7, 7)]);
  expect(t.take()).toEqual([built(15, 7, 7, 7, 7)]);
});

test('a page that is newer than the live bars from before its request wins over them', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5, 12));
  expect(await t.load([...upTo(4), at(5, 13)])).toEqual([built(0, 10, 13, 10, 13)]);
});

test('a page that is behind the live bars from before its request loses to them', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5, 12));
  t.source.onBar(at(5, 30));
  t.source.onBar(at(6, 13));
  // It ends before 10:06, so its 10:05 is not the last state of that minute.
  expect(await t.load([...upTo(4), at(5, 12)])).toEqual([built(0, 10, 30, 10, 13)]);
  // Now the open bar is whole, so the next page does not have to reach the last live bar.
  expect(await t.load(upTo(4))).toEqual([built(0, 10, 30, 10, 13)]);
});

test('a history of closed bars only is enough for a reload while the open bar is whole', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onBar(at(5, 12));
  t.source.onBar(at(6, 13));
  expect(await t.load(upTo(4))).toEqual([built(0, 10, 13, 10, 13)]);
  t.source.onBar(at(16, 7));
  const page = t.load(upTo(14)); // it does not reach the open bar
  t.feed.pages.push([]);
  await expect(page).rejects.toThrow('stale');
});

test('what a page has of the open bar stays, although the chart asked without a disconnect', async () => {
  const t = await setup().chart([at(0)]);
  t.source.onBar(at(0));
  const slept = [{ ...at(0, 12), open: 10, high: 15, low: 10 }, at(1, 11), at(2, 4)];
  expect(await t.load(slept)).toEqual([built(0, 10, 15, 4, 4)]);
  t.take();
  t.source.onBar(at(2, 5));
  t.source.onBar(at(3, 6));
  expect(t.take()).toEqual([built(0, 10, 15, 5, 5), built(0, 10, 15, 5, 6)]);
});

test('small bars that came after the request stay in the open bar, over those of the page', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(4, 20));
  t.source.onBar(at(5, 3));
  page.resolve([...upTo(2), at(3, 30), at(4, 11)]);
  expect(await reload).toEqual([built(0, 10, 30, 3, 3)]);
  t.take();
  t.source.onBar(at(6, 12));
  expect(t.take()).toEqual([built(0, 10, 30, 3, 12)]);
});

test('a page that holds the next bar already does not close the open one, and still corrects it', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14));
  await t.load([...upTo(12), at(13, 30), at(14), at(15, 7)]);
  t.take();
  t.source.onBar(at(14, 12));
  t.source.onBar(at(15, 8));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 12), built(15, 8, 8, 8, 8)]);
});

test('live bars that come later than the history are not late, and what the page had of the next minutes comes with them', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4, 11));
  await t.load([...upTo(3), at(4, 11), at(5, 30), at(6, 9)]);
  t.take();
  for (const close of [12, 13, 14, 15]) {
    t.source.onBar(at(4, close));
  }
  expect(t.take()).toEqual([12, 13, 14, 15].map((close) => built(0, 10, close, 10, close)));
  t.source.onBar(at(5, 31));
  t.source.onBar(at(7, 12));
  expect(t.take()).toEqual([built(0, 10, 31, 10, 31), built(0, 10, 31, 9, 12)]);
  // The same over the end of the bar.
  await t.load([...upTo(14), at(15, 7), at(16, 30), at(17)]);
  t.source.onBar(at(14));
  t.take();
  for (const close of [8, 9, 11, 12]) {
    t.source.onBar(at(15, close));
  }
  expect(t.take()).toEqual([8, 9, 11, 12].map((close) => built(15, close, close, close, close)));
  t.source.onBar(at(18, 13));
  expect(t.take()).toEqual([built(15, 12, 30, 10, 13)]);
});

test('the next bar begins, and the one before it has what only the page had of its end', async () => {
  const t = await setup().chart(upTo(13));
  t.source.onBar(at(13));
  await t.load([...upTo(13), at(14, 30)]);
  t.source.onBar(at(13, 12));
  t.take();
  t.source.onBar(at(15));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 30), built(15, 10, 10, 10, 10)]);
});

test('what only the page before the last one had of the end of a bar comes with the live bars too', async () => {
  const t = await setup().chart(upTo(13));
  t.source.onBar(at(13));
  await t.load([...upTo(13), at(14, 30), at(15, 40)]);
  t.source.onBar(at(13, 12));
  await t.load([at(15, 9), at(16)]);
  t.take();
  t.source.onBar(at(16));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 30), built(15, 9, 10, 9, 10)]);
});

test('of the end of a bar the last page counts: a minute that it has no more is gone, and one that changes in it later is as it was', async () => {
  const t = await setup().chart(upTo(13));
  t.source.onBar(at(13));
  await t.load([...upTo(13), at(14, 99), at(15)]);
  const page = [...upTo(12), at(13, 12), at(15), at(16)];
  await t.load(page);
  page.at(-1)!.high = 99;
  t.take();
  t.source.onBar(at(17));
  expect(t.take()).toEqual([built(15, 10, 10, 10, 10)]);
});

test('a correction of an earlier small bar in the open bar is built in', async () => {
  const t = await setup().chart([at(-5, 99), ...upTo(4)], '30m');
  t.source.onBar(at(4));
  t.source.onBar(at(6));
  t.take();
  t.source.onBar(at(3, 30));
  t.source.onBar(at(5, 2)); // a trade that was reported late
  t.source.onBar(at(6, 11));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 10), built(0, 10, 30, 2, 10), built(0, 10, 30, 2, 11)]);
  expect(console.warn).not.toHaveBeenCalled();
});

test('the third earlier small bar in a row counts as rejected, because the price stands still', async () => {
  const t = await setup().chart(upTo(6));
  t.source.onBar(at(6));
  t.take();
  for (const minute of [1, 2]) {
    t.source.onBar(at(minute, 20 + minute));
  }
  expect(t.take()).toEqual([built(0, 10, 21, 10, 10), built(0, 10, 22, 10, 10)]);
  t.source.onBar(at(3, 23));
  expect(t.take()).toEqual([{ ...at(3, 23), time: TEN - 1 }]); // older than the open bar, so the loader rejects it
  t.source.onBar(at(6, 11));
  expect(t.take()).toEqual([built(0, 10, 23, 10, 11)]);
});

test('a correction of a small bar in a closed bar is not built in, with one warning', async () => {
  const t = await setup().chart(upTo(15));
  t.source.onBar(at(15));
  t.take();
  t.source.onBar(at(14, 99));
  t.source.onBar(at(13, 99));
  expect(t.take()).toEqual([at(14, 99), at(13, 99)]); // the loader rejects and counts them
  expect(console.warn).toHaveBeenCalledTimes(1);
  t.source.onBar(at(16, 11));
  expect(t.take()).toEqual([built(15, 10, 11, 10, 11)]);
});

test('a small bar of a closed bar is not passed on while a page loads: the loader may not have the open bar yet', async () => {
  const t = await setup().chart(upTo(15));
  t.source.onBar(at(15));
  t.take();
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(14, 99));
  expect(t.take()).toEqual([]);
  page.resolve(upTo(15));
  await reload;
});

test('a page from before rejected small bars does not close the hole that they left', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  const page = deferred();
  const reload = t.load(page.promise); // of another chart with the same symbol object
  for (let i = 0; i < 3; i++) {
    t.source.onBar({ ...at(5), close: NaN });
  }
  t.take();
  t.source.onBar(at(6));
  expect(t.take()).toEqual(ASKED);
  page.resolve(upTo(4));
  await reload;
  t.source.onBar(at(6, 11));
  expect(t.take()).toEqual([]);
  expect(await t.load([...upTo(4), at(5, 30), at(6)])).toEqual([built(0, 10, 30, 10, 10)]);
});

test('a correction as the first live bar asks for a repair, because more may have been missed', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(3, 30));
  expect(t.take()).toEqual(ASKED);
  expect(await t.load([...upTo(2), at(3, 30), at(4)])).toEqual([built(0, 10, 30, 10, 10)]);
});

test('a correction after the request wins over a page from before it', async () => {
  for (const gap of [false, true]) {
    const t = await setup().chart(upTo(19));
    t.source.onBar(at(gap ? 21 : 19));
    const page = deferred();
    const reload = t.load(page.promise);
    t.source.onBar(at(16, 30));
    t.source.onBar(at(3, 40)); // in a closed bar: only the page can still be corrected
    page.resolve(upTo(20));
    expect(await reload).toEqual([built(0, 10, 40, 10, 10), built(15, 10, 30, 10, 10)]);
    t.take();
    t.source.onBar(at(21, 11));
    expect(t.take()).toEqual([built(15, 10, 30, 10, 11)]);
  }
});

test('a correction before the request is in the page, unless the page is behind', async () => {
  const start = async () => {
    const t = await setup().chart(upTo(4));
    t.source.onBar(at(6)); // a gap
    t.source.onBar(at(5, 30));
    return t;
  };
  const upToDate = await start();
  expect(await upToDate.load([...upTo(4), at(5, 31), at(6)])).toEqual([built(0, 10, 31, 10, 10)]);
  const behind = await start();
  expect(await behind.load([...upTo(4), at(5, 12)])).toEqual([built(0, 10, 30, 10, 10)]);
});

test('a correction from before the first bar of a page does not start a partial bar', async () => {
  const t = await setup().chart(upTo(34));
  t.source.onBar(at(34));
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(3, 99));
  page.resolve(upTo(34).slice(15));
  expect((await reload).map((b) => b.time)).toEqual([at(15).time, at(30).time]);
});

test('after a disconnect nothing is emitted until a page requested after the reconnect', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  const early = deferred();
  const before = t.load(early.promise);
  t.source.onDisconnect();
  t.source.onBar(at(5));
  t.source.onReconnect();
  t.source.onBar(at(7, 12));
  expect(t.take()).toEqual([built(0, 10, 10, 10, 10), ...ASKED]);

  early.resolve(upTo(5)); // from before the gap at 10:06
  await before;
  t.source.onBar(at(7, 13));
  expect(t.take()).toEqual([]);

  expect(await t.load([...upTo(5), at(6, 50), at(7, 12)])).toEqual([built(0, 10, 50, 10, 12)]);
  t.source.onBar(at(8, 9));
  expect(t.take()).toEqual([built(0, 10, 50, 10, 12), built(0, 10, 50, 9, 9)]);
});

test('a page that arrives while disconnected does not make the subscription live', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onDisconnect();
  await t.load(upTo(5));
  t.source.onBar(at(8));
  expect(t.take()).toEqual(['disconnect']);
});

test('a page that ends before a live bar from before the disconnect is stale', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onBar(at(5, 40));
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(7, 12));
  t.take();
  const page = t.load(upTo(4));
  t.feed.pages.push([]);
  await expect(page).rejects.toThrow('stale');
  await expect(t.load([])).rejects.toThrow('stale');
  t.source.onBar(at(8, 13));
  expect(t.take()).toEqual([]);
  // The loader retries, and the live bars since the reconnect are still there.
  expect(await t.load([...upTo(4), at(5, 41), at(6, 1), at(7, 12)])).toEqual([built(0, 10, 41, 1, 13)]);
});

test('a live bar that waited for a page counts as known after the next disconnect', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(6)); // asks for a repair
  t.source.onDisconnect();
  t.source.onReconnect();
  await expect(t.load(upTo(3))).rejects.toThrow('stale'); // lacks two
});

test('the bars of a page count as known after the next disconnect', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onDisconnect();
  t.source.onReconnect();
  await t.load(upTo(9));
  t.source.onDisconnect();
  t.source.onReconnect();
  await expect(t.load(upTo(7))).rejects.toThrow('stale or empty page');
});

test('a reload that fails or is aborted changes nothing', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.take();
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(5, 12));
  page.reject(new Error('boom'));
  await expect(reload).rejects.toThrow('boom');
  t.source.onBar(at(6, 13));
  expect(t.take()).toEqual([built(0, 10, 12, 10, 12), built(0, 10, 13, 10, 13)]);

  const controller = new AbortController();
  const aborted = deferred();
  const dropped = t.load(aborted.promise, controller.signal);
  controller.abort();
  aborted.resolve(upTo(5));
  await expect(dropped).rejects.toThrow('aborted');
  t.source.onBar(at(7, 14));
  expect(t.take()).toEqual([built(0, 10, 14, 10, 14)]);

  // No page is on its way any more, so the loader gets late small bars again and counts them.
  t.source.onBar(at(15));
  t.source.onBar(at(14, 99));
  expect(t.take()).toEqual([built(15, 10, 10, 10, 10), built(0, 10, 99, 10, 99)]);
  // One that changes no price of the closed bar: before the first bar that it got, or it would be put into the list.
  t.source.onBar(at(13, 99));
  expect(t.take()).toEqual([at(-2, 99)]);
});

test('a reload that fails after a gap keeps the live bars for the next one', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5, 12));
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(6, 13));
  page.reject(new Error('boom'));
  await expect(reload).rejects.toThrow('boom');
  t.source.onBar(at(7, 9));
  expect(t.take()).toEqual(ASKED);
  expect(await t.load([...upTo(4), at(5, 12)])).toEqual([built(0, 10, 13, 9, 9)]);
});

test.each([true, false])(
  'any reload that started after a gap closes it, the older one first: %s',
  async (olderFirst) => {
    const t = await setup().chart(upTo(4));
    t.source.onBar(at(5, 12));
    t.take();
    const pages = [deferred(), deferred()];
    const older = t.load(pages[0]!.promise);
    t.source.onBar(at(6, 13));
    const newer = t.load(pages[1]!.promise);
    t.source.onBar(at(7, 14));
    expect(t.take()).toEqual([]);
    pages[olderFirst ? 0 : 1]!.resolve([...upTo(4), at(5, 12), at(6, 13)]);
    expect(await (olderFirst ? older : newer)).toEqual([built(0, 10, 14, 10, 14)]);
    t.source.onBar(at(8, 9));
    expect(t.take()).toEqual([built(0, 10, 14, 10, 14), built(0, 10, 14, 9, 9)]);
    pages[olderFirst ? 1 : 0]!.resolve([...upTo(4), at(5, 12), at(6, 13)]);
    expect(await (olderFirst ? newer : older)).toEqual([built(0, 10, 14, 9, 9)]);
    t.source.onBar(at(9, 11));
    expect(t.take()).toEqual([built(0, 10, 14, 9, 11)]);
  },
);

test('charts on one feed do not disturb each other', async () => {
  const { chart } = setup();
  const a = await chart([...upTo(3), at(4, 30)]);
  const b = await chart([...upTo(3), at(4, 30)]);
  const long = await chart([at(-10, 5), ...upTo(3), at(4, 30)], '4h');
  for (const t of [a, b, long]) {
    t.source.onBar(at(4, 30));
  }
  expect(a.take()).toEqual([built(0, 10, 30, 10, 30)]);
  expect(b.take()).toEqual([built(0, 10, 30, 10, 30)]);
  expect(long.take()).toEqual([built(-120, 5, 30, 5, 30)]);
  a.source.onDisconnect();
  a.source.onReconnect();
  const page = deferred();
  const reload = a.load(page.promise);
  for (const t of [a, b]) {
    t.source.onBar(at(5, 40));
  }
  expect(a.take()).toEqual(ASKED);
  expect(b.take()).toEqual([built(0, 10, 40, 10, 40)]);
  page.resolve(upTo(5));
  expect(await reload).toEqual([built(0, 10, 40, 10, 40)]);
  a.unsubscribe();
  b.source.onBar(at(6));
  expect(b.take()).toEqual([built(0, 10, 40, 10, 10)]);
});

test('a live bar outside the session is left out', async () => {
  const t = await setup('1000-1010').chart(upTo(4));
  t.source.onBar(at(-1));
  t.source.onBar(at(11));
  expect(t.take()).toEqual([]);
  expect(console.warn).toHaveBeenCalledTimes(1);
  t.source.onBar(at(4, 11));
  expect(t.take()).toHaveLength(1);
});

test('a bad live bar is passed on for the loader to report and is not built in', async () => {
  const t = await setup().chart(upTo(4));
  const bad = { ...at(4), high: NaN };
  t.source.onBar(bad);
  t.source.onBar(null as unknown as Bar);
  t.source.onBar(at(4, 11));
  expect(t.take()).toEqual([bad, null, built(0, 10, 11, 10, 11)]);
});

test('a datafeed that reuses its bar objects', async () => {
  const last = at(4, 30);
  const t = await setup().chart([...upTo(3), last]);
  t.source.onBar(last);
  Object.assign(last, at(5, 12));
  t.source.onBar(last);
  Object.assign(last, at(6, 8));
  t.source.onBar(last);
  expect(t.take()).toEqual([built(0, 10, 30, 10, 30), built(0, 10, 30, 10, 12), built(0, 10, 30, 8, 8)]);
});

test('a datafeed that turns the last bar of a page into the next live bar', async () => {
  const last = at(4, 30);
  const t = await setup().chart([...upTo(3), last]);
  t.source.onBar(Object.assign(last, at(5, 12)));
  expect(t.take()).toEqual(ASKED); // the end of 10:04 may have been missed
});

test('unsubscribe', async () => {
  const { feed, chart } = setup();
  const t = await chart(upTo(4));
  t.unsubscribe();
  expect(feed.calls.filter((call) => call === 'unsubscribe')).toHaveLength(1);
  t.source.onBar(at(4));
  t.source.onBar(at(5));
  expect(t.take()).toEqual([]);
  // Its live bars have no say in later pages.
  expect(await t.load([])).toEqual([]);
});

test('a page that arrives after unsubscribe comes as it is', async () => {
  const t = await setup().chart(upTo(4));
  const page = deferred();
  const reload = t.load(page.promise);
  t.unsubscribe();
  page.resolve([]);
  expect(await reload).toEqual([]);
});

test('a chart that is destroyed by the disconnect is not told about the reconnect', async () => {
  const t = await setup().chart(upTo(4));
  t.handlers.onDisconnect = t.unsubscribe;
  t.source.onBar(at(5));
  expect(t.take()).toEqual([]);
});

test('a subscribeBars that throws leaves nothing behind', async () => {
  const { feed, chart } = setup();
  const t = await chart(upTo(4));
  t.unsubscribe();
  const subscribeBars = feed.subscribeBars;
  feed.subscribeBars = () => {
    throw new Error('no socket');
  };
  expect(t.subscribe).toThrow('no socket');
  expect(await t.load([])).toEqual([]);
  await t.load(upTo(4));
  feed.subscribeBars = subscribeBars;
  t.subscribe();
  feed.emit(at(4, 11));
  expect(t.take()).toEqual([built(0, 10, 11, 10, 11)]);
});
