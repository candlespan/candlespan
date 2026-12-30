import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ViewState } from '../../../src/chart/view-state.ts';
import { visibleRange } from '../../../src/scale/view.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { live, loaded, stale, tick } from '../../helpers/loader-setup.ts';

// What the live stream has said and what a page says about the same bars, over repairs that start again.

const M = 60_000;
const at = (minute: number, close = minute, closed = false): Bar => ({
  ...bar(minute * M, close),
  ...(closed && { closed }),
});
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
const down = () => Promise.reject(new Error('down'));
/** A history that answers as a server does. */
const history =
  (all: () => readonly Bar[]) =>
  async ({ before = Infinity, limit = 1000 }: { before?: number; limit?: number }) =>
    all()
      .filter(({ time }) => time < before)
      .slice(-limit);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Loaded = Awaited<ReturnType<typeof loaded>>;
const minutes = (t: Loaded) => t.loader.bars.map(({ time }) => time / M);
const find = (t: Loaded, minute: number) => t.loader.bars.find(({ time }) => time === minute * M);

test('a correction during an outage stays after another reconnect, when the page does not go back to it', async () => {
  const t = await loaded(range(1, 10));
  for (let i = 10; i <= 200; i++) t.feed.emit(at(i));
  t.feed.getBars = down;
  t.feed.reconnect();
  t.feed.emit(at(201));
  await tick(3);
  t.feed.emit(at(100, 999, true));
  t.feed.getBars = history(() => range(1, 202));
  t.feed.disconnect();
  t.feed.reconnect();
  t.feed.emit(at(202));
  await tick(0);
  expect([t.states.at(-1), find(t, 100)]).toEqual([live, at(100, 999, true)]);
});

test('a corrected bar that no page has yet stays corrected after another reconnect', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = down;
  t.feed.reconnect();
  for (const each of [at(11), at(12)]) t.feed.emit(each);
  await tick(3);
  t.feed.emit(at(11, 999, true));
  t.feed.disconnect();
  t.feed.getBars = async () => range(1, 10);
  t.feed.reconnect();
  t.feed.emit(at(12, 13));
  await tick(7);
  expect([t.states.at(-1), t.loader.bars.slice(-2)]).toEqual([live, [at(11, 999, true), at(12, 13)]]);
});

/** The history is down, and meanwhile the bar of minute 11 is corrected. */
async function correctedWhileDown(): Promise<Loaded> {
  const t = await loaded(range(1, 10));
  for (const minute of [10, 11, 12]) t.feed.emit(at(minute));
  t.feed.getBars = down;
  t.feed.reconnect();
  for (const each of [at(10), at(12), at(11, 500)]) t.feed.emit(each);
  await tick(0);
  return t;
}

test('a page that was asked for during an outage wins over a correction from before it', async () => {
  const t = await correctedWhileDown();
  t.feed.disconnect();
  t.feed.getBars = async () => [...range(1, 10), at(11, 999), at(12)];
  await tick(1);
  t.feed.getBars = async () => range(12, 13); // does not go back to it
  t.feed.reconnect();
  await tick(0);
  expect([t.states.at(-1), find(t, 11)]).toEqual([live, at(11, 999)]);
});

test('a page from after a silent pause wins over a correction from before it', async () => {
  const t = await correctedWhileDown();
  await tick(32);
  t.feed.getBars = async () => [...range(1, 10), at(11, 999), ...range(12, 15)];
  t.feed.emit(at(15));
  await tick(30);
  expect([t.states.at(-1), find(t, 11)]).toEqual([live, at(11, 999)]);
});

test('a repeated bar does not undo what a page has corrected, however long ago it came', async () => {
  const t = await loaded(range(1, 10));
  for (let i = 10; i <= 500; i++) t.feed.emit(at(i));
  t.feed.getBars = async () => [...range(1, 9), at(10, 999, true), ...range(11, 500)];
  t.feed.reconnect();
  await tick(0);
  t.feed.emit(at(10));
  expect([t.states.at(-1), find(t, 10)]).toEqual([live, at(10, 999, true)]);
});

test('a second gap in silence while the history is down: it is told of, and the next page fills it', async () => {
  const t = await loaded(range(1, 10));
  t.feed.getBars = down;
  t.feed.reconnect();
  t.feed.emit(at(11));
  await tick(32);
  t.feed.emit(at(15));
  t.feed.getBars = async () => range(1, 11);
  await tick(29);
  expect(t.states.at(-1)).toEqual(stale);
  await tick(7);
  expect([t.states.at(-1), minutes(t)]).toEqual([live, [...range(1, 11).map(({ close }) => close), 15]]);
  expect(t.errors.at(-1)!.message).toContain('may be missing after 1970-01-01T00:11');
  t.feed.getBars = async () => range(10, 15);
  t.feed.reconnect();
  await tick(0);
  expect(minutes(t)).toEqual(range(1, 15).map(({ close }) => close));
});

test('a hole that was let go counts again when the bars before it come back', async () => {
  let known = range(1, 110);
  const t = await loaded(known);
  t.feed.getBars = history(() => known);
  t.feed.emit(at(114));
  await tick(7);
  for (let i = 115; i <= 1113; i++) t.feed.emit(at(i));
  t.loader.dropOldest(110);
  t.loader.needOlder();
  await tick(0);
  expect(minutes(t).slice(108, 112)).toEqual([109, 110, 114, 115]);
  known = range(1, 1113);
  t.feed.reconnect();
  await tick(0);
  expect([t.states.at(-1), minutes(t)]).toEqual([live, known.map(({ close }) => close)]);
});

test('a bar that the last page lacked is right after the next one, however many bars have come since', async () => {
  let known = range(1, 10);
  const t = await loaded(known);
  t.feed.getBars = history(() => known);
  t.feed.emit(at(10));
  t.feed.emit(at(11));
  t.feed.reconnect();
  t.feed.emit(at(12));
  await tick(7);
  for (let i = 13; i <= 300; i++) t.feed.emit(at(i));
  known = [...range(1, 10), at(11, 999), ...range(12, 300)]; // its last prices were lost
  t.feed.reconnect();
  await tick(0);
  expect([t.states.at(-1), find(t, 11)]).toEqual([live, at(11, 999)]);
});

test('the news that a bar is closed stays when a page has the same prices without it', async () => {
  const t = await loaded(range(1, 10));
  t.feed.emit(at(10));
  t.feed.getBars = down;
  t.feed.reconnect();
  t.feed.emit(at(11));
  await tick(3);
  t.feed.emit(at(10, 10, true));
  t.feed.getBars = async () => range(1, 11);
  await tick(4);
  expect([t.states.at(-1), find(t, 10)]).toEqual([live, at(10, 10, true)]);
});

test('a correction for an older page that is on its way', async () => {
  const t = await loaded(range(1, 10));
  t.feed.emit(at(10));
  for (let i = 11; i <= 20; i++) t.feed.emit(at(i));
  t.loader.dropOldest(15);
  t.feed.pages = [range(1, 15)];
  t.loader.needOlder();
  t.feed.emit(at(12, 999));
  await tick(0);
  expect([minutes(t).length, find(t, 12)]).toEqual([20, at(12, 999)]);
});

test('a view that is scrolled back stays at its time when a gap before it is filled', async () => {
  const t = await loaded(range(1, 100));
  const view = new ViewState({ barWidth: 10, minBarWidth: 1, maxBarWidth: 50, maxBars: false, rightBars: 0 });
  t.onBars.mockImplementation((appended, _, before) =>
    before ? view.replace(before, t.loader.bars, 400) : view.append(appended),
  );
  t.feed.getBars = down;
  t.feed.reconnect();
  for (let i = 121; i <= 200; i++) t.feed.emit(at(i));
  await tick(3);
  view.place({ barWidth: 10, rightOffset: -10 });
  const seen = () => {
    const { from, to } = visibleRange(view.shown, 400, t.loader.bars.length)!;
    return [minutes(t)[from], minutes(t)[to]];
  };
  expect(seen()).toEqual([151, 190]);
  t.feed.getBars = async () => range(1, 200);
  await tick(4);
  expect([t.loader.bars.length, seen()]).toEqual([200, [151, 190]]);
});
