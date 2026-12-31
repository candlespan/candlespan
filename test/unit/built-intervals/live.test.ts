import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ASKED, at, built, setup, upTo } from '../../helpers/built-setup.ts';
import { deferred } from '../../helpers/loader-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const warned = () => vi.mocked(console.warn).mock.calls.map(([message]) => String(message));

test('a datafeed that sends its last bars again with every update loses nothing by it', async () => {
  const t = await setup().chart(upTo(6));
  t.source.onBar(at(6));
  const again = [at(3), at(4), at(5)];
  for (const each of again) {
    t.source.onBar(each);
  }
  t.source.onBar(at(6, 11));
  t.take();
  for (const each of [...again, at(6, 12), ...again, at(6, 13)]) {
    t.source.onBar(each);
  }
  expect(t.take()).toEqual([built(0, 10, 12, 10, 12), built(0, 10, 13, 10, 13)]);
});

test('a small bar of a closed bar that says nothing new is no mistake of the datafeed', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14));
  t.source.onBar(at(15));
  t.take();
  // The first one is known from the page, and the second one is another one.
  t.source.onBar(at(13));
  expect(t.take()).toEqual([]);
  t.source.onBar(at(13, 99));
  expect(t.take()).toContainEqual(built(0, 10, 99, 10, 10));
});

test.each(['a reconnect', 'a silent pause'])('corrections from before %s do not count after it', async (gap) => {
  const t = await setup().chart(upTo(6));
  t.source.onBar(at(6));
  for (const minute of [1, 2]) {
    t.source.onBar(at(minute, 11));
  }
  if (gap === 'a reconnect') {
    t.source.onDisconnect();
    t.source.onReconnect();
  } else {
    await vi.advanceTimersByTimeAsync(31_000);
  }
  t.source.onBar(at(8));
  await t.load(upTo(8));
  t.take();
  t.source.onBar(at(7, 30));
  expect(t.take()).toEqual([built(0, 10, 30, 10, 10)]);
});

test('a closed bar that is corrected while a page loads waits for the page', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14));
  t.source.onBar(at(15));
  t.take();
  const page = deferred();
  const reload = t.load(page.promise);
  t.source.onBar(at(13, 99));
  expect(t.take()).toEqual([]);
  page.resolve(upTo(15));
  expect(await reload).toEqual([built(0, 10, 99, 10, 10), built(15, 10, 10, 10, 10)]);
});

test('a live bar that a page has left out stays in the open bar', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5, 30));
  t.source.onBar(at(6));
  expect(t.take()).toEqual(ASKED);
  // Requested after both.
  expect(await t.load([...upTo(4), at(6)])).toEqual([built(0, 10, 30, 10, 10)]);
});

test('an open bar without its first small bars does not stay over a page that has them', async () => {
  const t = await setup().chart(upTo(12));
  t.source.onBar(at(12));
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(17));
  t.source.onReconnect(); // the connection has begun anew once more, and the history is late
  const late = t.load(upTo(12));
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push(upTo(12));
  }
  await vi.advanceTimersByTimeAsync(7000);
  await late;
  t.source.onBar(at(17, 11));
  expect(t.take().at(-1)).toEqual(built(15, 11, 11, 11, 11));
  await t.load([...upTo(14), at(15, 20), at(16), at(17, 11)]);
  expect(t.take()).toEqual([built(15, 20, 20, 10, 11)]);
});

test('a page that corrects an open bar keeps what only it has of the next minutes', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  await t.load([...upTo(3), { ...at(4), high: 20 }, at(5, 99), at(15, 7)]);
  expect(t.take().at(-1)).toEqual(built(0, 10, 99, 10, 99));
});

test('a page that ends before what a young market has already shown is refused', async () => {
  const t = await setup().chart([at(0), at(1, 20)]);
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(5));
  const page = t.load([at(-1)]).catch((error: Error) => error.message);
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push([at(-1)]);
  }
  await vi.advanceTimersByTimeAsync(7000);
  expect(await page).toContain('stale');
});

test('what a short page has corrected counts more than the last seen state, which only fills its end', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4, 12));
  t.source.onDisconnect();
  t.source.onReconnect();
  const short = [...upTo(2), at(3, 50)];
  const page = t.load(short);
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push(short);
  }
  await vi.advanceTimersByTimeAsync(7000);
  expect(await page).toEqual([built(0, 10, 50, 10, 12)]);
  expect(warned()).toEqual([expect.stringContaining('so the open 15m bar has its last seen state until a later load')]);
});

test('who leaves while it waits for a newer page gets no bars, and nothing is asked again', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(8));
  const leaving = new AbortController();
  const page = t.load(upTo(5), leaving.signal).catch((cause: unknown) => cause);
  await vi.advanceTimersByTimeAsync(500);
  const asked = t.feed.calls.length;
  leaving.abort('gone');
  expect(await page).toBe('gone');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(t.feed.calls).toHaveLength(asked);
});

test('the page is told whether a late small bar is of a closed bar or makes the price stand still', async () => {
  const closed = await setup().chart(upTo(15));
  closed.source.onBar(at(15));
  closed.source.onBar(at(14, 99));
  expect(warned()).toEqual([expect.stringContaining('sent a small bar of a closed 15m bar')]);
  vi.mocked(console.warn).mockClear();
  const open = await setup().chart(upTo(6));
  open.source.onBar(at(6));
  for (const minute of [1, 2, 3]) {
    open.source.onBar(at(minute, 20 + minute));
  }
  expect(warned()).toEqual([expect.stringContaining('so the price of the 15m bar stands still')]);
});

test('a third correction in a row, which waits for a new price, is in the closed bar when the next one begins', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14));
  for (const minute of [1, 2, 3]) {
    t.source.onBar(at(minute, 20 + minute));
  }
  t.take();
  t.source.onBar(at(15));
  expect(t.take()).toEqual([built(0, 10, 23, 10, 10), built(15, 10, 10, 10, 10)]);
  t.source.onBar(at(30));
  expect(t.take()).toEqual([built(30, 10, 10, 10, 10)]);
});

test('after five corrections in a row the price stands still, and the next bar asks for a repair alone', async () => {
  const t = await setup().chart(upTo(14));
  t.source.onBar(at(14));
  for (const minute of [1, 2, 3, 4, 5]) {
    t.source.onBar(at(minute, 20 + minute));
  }
  t.take();
  t.source.onBar(at(15));
  expect(t.take()).toEqual(ASKED);
});
