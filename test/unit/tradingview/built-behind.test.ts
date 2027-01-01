import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Bar } from '../../../src/types.ts';
import { ASKED, at, built, setup, upTo } from '../../helpers/built-setup.ts';
import { deferred } from '../../helpers/loader-setup.ts';

// Built intervals with a history that is behind the live small bars.

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('live bars from before the request still extend a page that ends earlier, when 1, 2 and 4 s bring no newer one', async () => {
  const t = await setup().chart(upTo(4)); // a history of closed bars only
  t.source.onBar(at(5, 12));
  const page = t.load(upTo(4));
  t.feed.pages.push(upTo(4), upTo(4), upTo(4));
  await vi.advanceTimersByTimeAsync(7000);
  expect(await page).toEqual([built(0, 10, 12, 10, 12)]);
});

test('a page that ends before the first live bar since the gap is asked for again', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(8, 12));
  const page = t.load(upTo(5));
  await vi.advanceTimersByTimeAsync(500);
  t.source.onBar(at(8, 13));
  t.feed.pages.push([...upTo(5), at(6, 30), at(7), at(8)]);
  await vi.advanceTimersByTimeAsync(500);
  expect(await page).toEqual([built(0, 10, 30, 10, 10)]); // requested after both live bars, so it is fresher
  t.source.onBar(at(8, 14));
  expect(t.take()).toEqual([...ASKED, built(0, 10, 30, 10, 10), built(0, 10, 30, 10, 14)]);
});

test('the last small bar once more after a reconnect does not hide that the page lacks the first new one', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(4));
  t.source.onBar(at(8));
  const page = t.load(upTo(5));
  t.feed.pages.push([...upTo(5), at(6, 30), at(7), at(8)]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await page).toEqual([built(0, 10, 30, 10, 10)]);
});

test.each([
  ['the first new one after a page that lacks some is one after a gap', upTo(5), at(8), 1],
  ['the newest one of the page is enough', upTo(5), at(5, 12), 0],
  ['a page that ends with it has nothing to prove', upTo(4), at(5, 12), 0],
])('the last small bar once more before the page of a reconnect: %s', async (_name, page, next, gaps) => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(4));
  await t.load(page);
  t.take();
  t.source.onBar(next);
  expect(t.take().filter((each) => each === 'disconnect')).toHaveLength(gaps);
});

test('a listing without a history that gets its first bar after a reconnect is not asked for again', async () => {
  const t = await setup().chart([]);
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(5, 12));
  // Without a second: the page of a new listing is empty, and not late.
  expect(await t.load([])).toEqual([built(0, 12, 12, 12, 12)]);
});

test('after rejected small bars a page that lacks the live one is asked for again, although the last one lacked it too', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(5));
  const first = t.load(upTo(4));
  t.feed.pages.push(upTo(4), upTo(4), upTo(4));
  await vi.advanceTimersByTimeAsync(7000);
  await first;
  for (let i = 0; i < 3; i++) {
    t.source.onBar({ ...at(5), close: NaN });
  }
  t.source.onBar(at(6));
  const page = t.load(upTo(5));
  t.feed.pages.push([...upTo(4), at(5, 30), at(6)]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await page).toEqual([built(0, 10, 30, 10, 10)]);
});

test('a page after a gap goes back to the small bars that the page of the gap before it lacked', async () => {
  const t = await setup().chart(upTo(20));
  const gap = () => {
    t.source.onDisconnect();
    t.source.onReconnect();
  };
  const asked = () => t.feed.calls.splice(0);
  t.source.onBar(at(20));
  gap();
  t.source.onBar(at(31));
  // The history is late for 7 seconds and more, so nobody knows what traded until 10:31.
  const late = t.load(upTo(25));
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push(upTo(25));
  }
  await vi.advanceTimersByTimeAsync(7000);
  await late;
  gap();
  t.source.onBar(at(46));
  asked();
  const load = t.load([at(44), at(45), at(46)]);
  t.feed.pages.push([...upTo(28).slice(15), at(29, 50), ...upTo(43).slice(30)], upTo(14));
  const page = await load;
  expect(asked()).toEqual(['bars latest', `bars before ${at(44).time}`, `bars before ${at(15).time}`]);
  // One bar before it too: with other prices the oldest bar of a page would look like the start of another history.
  expect(page.map(({ time, high }) => [(time - at(0).time) / 60_000, high])).toEqual([
    [0, 10],
    [15, 50],
    [30, 10],
    [45, 10],
  ]);
  gap();
  t.source.onBar(at(47));
  await t.load([at(45), at(46), at(47)]);
  expect(asked()).toEqual(['bars latest']);
});

/** The minutes of 10:15 to 10:22 and the live 10:29. The history never had those between them. */
async function withHole() {
  const t = await setup().chart(upTo(20));
  const gap = () => {
    t.source.onDisconnect();
    t.source.onReconnect();
  };
  t.source.onBar(at(20));
  gap();
  t.source.onBar(at(29));
  const late = t.load(upTo(22));
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push(upTo(22));
  }
  await vi.advanceTimersByTimeAsync(7000);
  await late;
  /** What is asked for after a gap in the next bars. Each page is a request. */
  const loadLater = async (...pages: Bar[][]) => {
    t.source.onBar(at(30));
    gap();
    t.source.onBar(at(46));
    t.feed.calls.length = 0;
    const load = t.load(pages[0]!);
    t.feed.pages.push(...pages.slice(1));
    return { bars: await load, asked: t.feed.calls };
  };
  return { ...t, loadLater };
}
const newest = [at(44), at(45), at(46)];

test.each([
  ['goes back to them when a load before it was still too early to have them all', 25, 3],
  ['does not go back when a load before it had all of them', 29, 1],
])('minutes that a late history lacked: the page after the next gap %s', async (_, end, requests) => {
  const t = await withHole();
  await t.load(upTo(end));
  const { asked } = await t.loadLater(newest, upTo(43).slice(15), upTo(14));
  expect(asked).toHaveLength(requests);
});

test('the last small bar once more after a reconnect is not where the minutes end that a late history lacked', async () => {
  const t = await setup().chart(upTo(20));
  const gap = () => {
    t.source.onDisconnect();
    t.source.onReconnect();
  };
  t.source.onBar(at(20));
  gap();
  t.source.onBar(at(20));
  t.source.onBar(at(29));
  const late = t.load(upTo(19));
  for (let i = 0; i < 3; i++) {
    t.feed.pages.push(upTo(19));
  }
  await vi.advanceTimersByTimeAsync(7000);
  await late;
  await t.load(upTo(25)); // still without those from 10:26 to 10:28
  t.source.onBar(at(30));
  gap();
  t.source.onBar(at(46));
  t.feed.calls.length = 0;
  const load = t.load([at(44), at(45), at(46)]);
  t.feed.pages.push(upTo(43).slice(15), upTo(14));
  await load;
  expect(t.feed.calls).toHaveLength(3);
});

test('a server with one bar in an answer: the page has what 20 requests bring, although the missing minutes are older', async () => {
  const { loadLater } = await withHole();
  const { bars, asked } = await loadLater(...Array.from({ length: 21 }, (_, i) => [at(46 - i)]));
  expect(asked).toHaveLength(20);
  expect(bars).toEqual([built(30, 10, 10, 10, 10), built(45, 10, 10, 10, 10)]);
});

// A server that sends its last small bar once more after a reconnect, although its history has more by then.

const corrected = { ...at(5), high: 30, close: 25, volume: 2 };

test.each([
  ['after the page', true],
  ['while the page is on its way', false],
])('the last small bar once more %s brings no old price back, now or with the next one', async (_name, isAfter) => {
  const t = await setup().chart(upTo(5));
  const said = { ...at(5), volume: 1 };
  t.source.onBar(said);
  t.source.onDisconnect();
  t.source.onReconnect();
  t.take();
  const page = deferred();
  const load = t.load(page.promise);
  if (!isAfter) {
    t.source.onBar(said);
  }
  page.resolve([...upTo(4), corrected]);
  await load;
  if (isAfter) {
    t.source.onBar(said);
  }
  expect(t.take()).toMatchObject([{ high: 30, close: 25 }]);
  t.source.onBar(at(6, 12));
  expect(t.take()).toMatchObject([{ high: 30, close: 12 }]);
});

test('the last small bar once more wins over a history that is behind, and so does news that is said twice', async () => {
  const t = await setup().chart(upTo(5));
  const said = { ...at(5, 20), high: 40 };
  t.source.onBar(said);
  t.source.onDisconnect();
  t.source.onReconnect();
  const page = deferred();
  const load = t.load(page.promise);
  t.source.onBar(said);
  page.resolve([...upTo(4), corrected]);
  expect(await load).toMatchObject([{ high: 40, close: 20 }]);
  t.source.onDisconnect();
  t.source.onReconnect();
  const next = deferred();
  const again = t.load(next.promise);
  for (let i = 0; i < 2; i++) {
    t.source.onBar(at(5, 21));
  }
  next.resolve([...upTo(4), corrected]);
  expect(await again).toMatchObject([{ close: 21 }]);
});

test.each([[], [at(5, 13)], [at(6, 14)]])(
  'a page that lacks only the last small bar from before a gap is used after 1, 2 and 4 s: then %j',
  async (...after) => {
    const t = await setup().chart(upTo(4));
    t.source.onBar(at(4));
    t.source.onBar({ ...at(5, 12), high: 30 });
    t.source.onDisconnect();
    t.source.onReconnect();
    t.take();
    let page: unknown = null;
    void t.load(upTo(4)).then((bars) => (page = bars));
    t.feed.pages.push(upTo(4), upTo(4), upTo(4));
    for (const each of after) {
      t.source.onBar(each);
    }
    await vi.advanceTimersByTimeAsync(6999);
    expect([page, t.take(), vi.mocked(console.warn).mock.calls.length]).toEqual([null, [], 0]);
    await vi.advanceTimersByTimeAsync(1);
    const [close, high] = after.length ? [after[0]!.close, after[0]!.time === at(5).time ? 13 : 30] : [12, 30];
    const open = built(0, 10, high, 10, close);
    expect(page).toEqual([open]);
    // Without a live bar since the gap that price may be an old one.
    expect(t.take()).toEqual(after.length ? [open] : ['disconnect']);
    expect(vi.mocked(console.warn).mock.calls).toEqual([[expect.stringContaining('ends before the last 1m bar')]]);
    t.source.onBar(at(after[0] ? 6 : 5, 20)); // it is whole again
    expect(t.take()).toMatchObject(after.length ? [{ close: 20 }] : ['reconnect', { close: 20 }]);
  },
);

test.each([
  ['a disconnect', 7],
  ['a pause', 8],
])('a live small bar that waited for a page keeps its high when no page ever has it: after %s', async (gap, next) => {
  const t = await setup().chart(upTo(4));
  t.source.onBar({ ...at(6, 12), high: 50 }); // asks for a repair
  if (gap === 'a disconnect') {
    t.source.onDisconnect();
    t.source.onReconnect();
  } else {
    await vi.advanceTimersByTimeAsync(31_000);
  }
  t.source.onBar(at(next, 13));
  const page = t.load(upTo(5));
  t.feed.pages.push(upTo(5), upTo(5), upTo(5));
  await vi.advanceTimersByTimeAsync(7000);
  expect(await page).toEqual([built(0, 10, 50, 10, 13)]);
});

test('a page that another chart asked for before a pause does not make the open bar whole', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  const old = deferred();
  const page = t.load(old.promise);
  await vi.advanceTimersByTimeAsync(31_000);
  t.take();
  t.source.onBar(at(8, 12));
  old.resolve(upTo(4)); // lacks 5, 6 and 7
  await page;
  expect(t.take()).toEqual(ASKED);
  await t.load([...upTo(5), at(6, 30), at(7), at(8, 12)]);
  expect(t.take()).toEqual([built(0, 10, 30, 10, 12)]);
});

test('two charts of one symbol and a page that lacks the last small bar of both: the one does not prove it to the other', async () => {
  const t = await setup().chart(upTo(4));
  t.subscribe();
  for (const source of t.feed.handlers.slice(-2)) {
    source.onBar(at(4));
    source.onBar(at(5, 12));
    source.onDisconnect();
    source.onReconnect();
  }
  t.take();
  const lacking = t.load(upTo(4));
  t.feed.pages.push(upTo(4), upTo(4), upTo(4));
  await vi.advanceTimersByTimeAsync(7000);
  expect(await lacking).toEqual([built(0, 10, 12, 10, 12)]);
  expect(t.take()).toEqual(['disconnect', 'disconnect']);
  t.source.onBar(at(8));
  expect(t.take()).toEqual(ASKED); // 6 and 7 may be missing
});

test('a page for another chart brings the small bar that was missing: the first chart still hears of the reconnect', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onBar(at(5, 12));
  t.source.onDisconnect();
  t.source.onReconnect();
  const lacking = t.load(upTo(4));
  t.feed.pages.push(upTo(4), upTo(4), upTo(4));
  await vi.advanceTimersByTimeAsync(7000);
  await lacking;
  t.take();
  await t.load([...upTo(4), at(5, 30)]);
  expect(t.take()).toEqual([]);
  t.source.onBar(at(5, 31));
  expect(t.take()).toEqual(['reconnect', built(0, 10, 31, 10, 31)]);
});

test('while only older small bars come after a gap, the last one from before it may be from the future: the page is stale', async () => {
  const t = await setup().chart(upTo(4));
  t.source.onBar(at(4));
  t.source.onBar(at(9, 7));
  t.source.onDisconnect();
  t.source.onReconnect();
  t.source.onBar(at(5));
  await expect(t.load(upTo(5))).rejects.toThrow('stale');
});

test('the last small bar of a page is kept as it came, although the datafeed changes its object later', async () => {
  const page = [...upTo(4), at(5, 30)];
  const t = await setup().chart(page);
  for (let i = 0; i < 2; i++) {
    page.at(-1)!.close = 1;
    t.source.onDisconnect();
    t.source.onReconnect();
    const lacking = t.load(upTo(4));
    t.feed.pages.push(upTo(4), upTo(4), upTo(4));
    await vi.advanceTimersByTimeAsync(7000);
    expect(await lacking).toEqual([built(0, 10, 30, 10, 30)]);
    page.splice(5, 1, at(5, 30));
    await t.load(page);
  }
});

test('the first small bar of a new built bar: a page for another chart that ends just before it is used too', async () => {
  const t = await setup().chart(upTo(13));
  for (const minute of [13, 14, 15]) {
    t.source.onBar(at(minute));
  }
  const page = t.load(upTo(14));
  t.feed.pages.push(upTo(14), upTo(14), upTo(14));
  await vi.advanceTimersByTimeAsync(7000);
  expect(await page).toEqual([built(0, 10, 10, 10, 10), built(15, 10, 10, 10, 10)]);
  await expect(t.load(upTo(13))).rejects.toThrow('stale');
});

test('a page that has a live bar with the same range and more volume has its later state', async () => {
  const t = await setup().chart(upTo(4));
  const state = { ...at(5), high: 12, low: 8 };
  t.source.onBar({ ...state, close: 9, volume: 5 });
  expect(await t.load([...upTo(4), { ...state, close: 11, volume: 7 }])).toMatchObject([{ close: 11 }]);
});

test.each([
  ['no volume', undefined, undefined],
  ['the same volume', 5, 5],
  ['a volume only live', 5, undefined],
  ['a volume only in the page', undefined, 5],
])('a page wins over an equal range from before its request, with %s', async (_name, before, after) => {
  const t = await setup().chart(upTo(4));
  const state = { ...at(5), high: 12, low: 8 };
  t.source.onBar({ ...state, close: 9, volume: before });
  expect(await t.load([...upTo(4), { ...state, close: 11, volume: after }])).toMatchObject([{ close: 11 }]);
  // The next load does not bring the old close back.
  expect(await t.load([...upTo(4), { ...state, close: 11, volume: after }])).toMatchObject([{ close: 11 }]);
});

test.each([
  ['a higher high', { high: 13 }],
  ['a lower low', { low: 7 }],
  ['more volume', { volume: 6 }],
  ['its end', { closed: true }],
])('a live bar from before the request with %s than the page is newer', async (_name, later) => {
  const t = await setup().chart(upTo(4));
  const state = { ...at(5), high: 12, low: 8, volume: 5 };
  t.source.onBar({ ...state, close: 9, ...later });
  expect(await t.load([...upTo(4), { ...state, close: 11 }])).toMatchObject([{ close: 9 }]);
});
