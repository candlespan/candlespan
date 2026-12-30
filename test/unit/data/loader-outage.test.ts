import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bar } from '../../helpers/bars.ts';
import { live, loaded, stale, tick } from '../../helpers/loader-setup.ts';

// Live bars come, but the history does not answer, or never has what is missing before them.

const M = 60_000;
const at = (minute: number, close?: number) => bar(minute * M, close);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
const times = (from: number, to: number) => range(from, to).map((b) => b.time);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('history is down and live bars come: after three failed tries they are shown, not live, and the next good page fills the hole', async () => {
  const t = await loaded(range(1, 10));
  const { getBars } = t.feed;
  t.feed.getBars = async () => {
    throw new Error('down');
  };
  t.feed.reconnect();
  t.feed.emit(at(14, 14));
  await tick(2.999);
  expect(t.times()).toEqual(times(1, 10));
  await tick(0.001); // tries at 0, 1 and 3 s
  expect([t.loader.bars.at(-1), t.states.at(-1)]).toEqual([at(14, 14), stale]);
  t.feed.emit(at(14, 15));
  t.feed.emit(at(15, 16));
  expect([t.loader.bars.slice(-2), t.states.at(-1)]).toEqual([[at(14, 15), at(15, 16)], stale]);
  t.feed.getBars = getBars;
  t.feed.pages = [range(12, 15), range(5, 11)];
  await tick(30);
  expect([t.times(), t.loader.bars.at(-1), t.states.at(-1)]).toEqual([times(1, 15), at(15, 16), live]);
});

/** Minutes 1 to 10 are loaded, the history is down since a reconnect. `answers` ends that. */
async function outage(first = range(1, 10)) {
  const t = await loaded(first);
  const answers = (...pages: Parameters<typeof loaded>) => {
    t.feed.pages = pages;
    t.feed.getBars = getBars;
  };
  const { getBars } = t.feed;
  t.feed.getBars = () => Promise.reject(new Error('down'));
  t.feed.reconnect();
  return { ...t, answers };
}

test('the first live bar comes after the third failed try: it is shown at once', async () => {
  const t = await outage();
  await tick(3);
  t.onBars.mockClear();
  t.feed.emit(at(14, 14));
  expect([t.loader.bars.at(-1), t.onBars.mock.calls, t.states.at(-1)]).toEqual([at(14, 14), [[1, 9]], stale]);
});

test('a connection that comes back again and again while the history is down: the tries are counted on', async () => {
  const t = await outage();
  t.feed.emit(at(11));
  for (let i = 0; i < 2; i++) {
    await tick(0.5);
    t.feed.disconnect();
    t.feed.reconnect();
    t.feed.emit(at(12 + i));
  }
  await tick(0);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 13), stale]);
  t.answers(range(5, 13));
  await tick(4);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 13), live]);
});

test('another disconnect while they are shown: they stay, and the gap goes back to before the first one', async () => {
  const t = await outage();
  t.feed.emit(at(14));
  await tick(3);
  t.feed.disconnect();
  t.feed.emit(at(16)); // appending it would hide the second gap
  expect(t.times()).toEqual([...times(1, 10), 14 * M]);
  t.answers(range(15, 20), range(8, 14));
  t.feed.reconnect();
  t.feed.emit(at(20, 21));
  await tick(1);
  expect([t.times(), t.loader.bars.at(-1), t.states.at(-1)]).toEqual([times(1, 20), at(20, 21), live]);
});

test('a history that is back but lacks the open bar has 7 s for it, as after any other gap', async () => {
  const t = await outage();
  t.feed.emit(at(11, 15));
  await tick(3);
  t.answers(...Array.from({ length: 9 }, () => range(1, 10)));
  await tick(4);
  await tick(6.999);
  expect([t.loader.bars.at(-1), t.states.at(-1)]).toEqual([at(11, 15), stale]);
  await tick(0.001);
  expect([t.loader.bars.at(-1), t.states.at(-1)]).toEqual([at(11, 15), live]);
  expect(t.errors.every(({ message }) => message === 'down')).toBe(true);
});

test('a new listing: its live bars are shown, and older ones can still be asked for later', async () => {
  const t = await outage([]);
  t.feed.emit(at(5));
  await tick(3);
  expect([t.times(), t.states.at(-1)]).toEqual([[5 * M], stale]);
  t.answers([at(5)]);
  await tick(4);
  expect([t.times(), t.states.at(-1), t.loader.complete]).toEqual([[5 * M], live, false]);
});

test('a late correction of a bar that is shown shows too, and stays over the page', async () => {
  const t = await outage();
  await tick(3);
  t.feed.emit(at(11));
  t.feed.emit(at(12));
  t.feed.emit(at(11, 17));
  expect(t.loader.bars.slice(-2)).toEqual([at(11, 17), at(12)]);
  t.answers(range(5, 12));
  await tick(4);
  expect(t.loader.bars.slice(-2)).toEqual([at(11, 17), at(12)]);
});

test('pages that only end too early keep to their own rule: the live bars wait', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = async () => range(1, 5);
  t.feed.reconnect();
  t.feed.emit(at(11));
  await tick(600);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 10), stale]);
});

test('a chart that is removed when they are shown reports nothing more', async () => {
  const t = await outage();
  t.feed.emit(at(11));
  t.onBars.mockImplementation(() => t.loader.destroy());
  await tick(600);
  expect([t.errors.length, vi.getTimerCount()]).toEqual([2, 0]);
});

test('a history that lacks a live bar after 7 s: one error says that bars may be missing, and a later page fills the hole', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = async () => range(1, 10);
  t.feed.emit(at(14));
  await tick(7);
  expect(t.states.at(-1)).toEqual(live);
  expect(t.errors.map(({ code, message }) => [code, message])).toEqual([
    ['invalid-data', expect.stringContaining('may be missing')],
  ]);
  t.feed.emit(at(15));
  await tick(3600);
  expect([t.errors.length, t.states.at(-1), t.times()]).toEqual([1, live, [...times(1, 10), 14 * M, 15 * M]]);
  t.feed.getBars = async ({ before = 17 * M }: { before?: number }) =>
    range(1, 16)
      .filter(({ time }) => time < before)
      .slice(-3);
  t.feed.reconnect();
  await tick(1);
  expect([t.times(), t.states.at(-1)]).toEqual([times(1, 16), live]);
});

test('each gap is told of on its own, and a page that reaches only the first one leaves the second', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = async () => range(1, 10);
  t.feed.emit(at(14));
  await tick(7);
  t.feed.getBars = async () => range(1, 15);
  t.feed.reconnect();
  t.feed.emit(at(20));
  await tick(7);
  expect([t.times(), t.states.at(-1)]).toEqual([[...times(1, 15), 20 * M], live]);
  expect(t.errors.map(({ message }) => message.match(/after (\S+)/)![1])).toEqual([
    '1970-01-01T00:10:00.000Z',
    '1970-01-01T00:15:00.000Z',
  ]);
});

test('a page without the last loaded bar and without a live one is one error', async () => {
  const t = await loaded(range(1, 10));
  t.feed.emit(at(10));
  t.feed.emit(at(11));
  t.feed.getBars = async () => range(1, 10);
  t.feed.reconnect();
  t.feed.emit(at(14));
  await tick(7);
  expect([t.states.at(-1), t.times()]).toEqual([live, [...times(1, 11), 14 * M]]);
  expect(t.errors.map(({ message }) => message)).toEqual([
    expect.stringMatching(/last loaded bar.*may be missing after 1970-01-01T00:11/),
  ]);
});

test('a hole from before the bars that a split has replaced is not asked for again', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = async () => range(1, 10);
  t.feed.emit(at(14));
  await tick(7);
  t.feed.getBars = async () => [at(12, 5), at(13, 5)];
  t.feed.reconnect();
  await tick(7);
  const getBars = vi.spyOn(t.feed, 'getBars').mockImplementation(async () => [at(13, 5), at(14, 5)]);
  t.feed.reconnect();
  await tick(1);
  expect([getBars.mock.calls.length, t.states.at(-1)]).toEqual([1, live]);
});
