import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ANSWER_LIMIT, type LimitedDatafeed } from '../../../src/data/time-limit.ts';
import { DatafeedGate } from '../../../src/wrappers/datafeed-gate.ts';
import type { Interval, SymbolInfo } from '../../../src/types.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';

const SECOND = 1000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const warn = vi.fn<(message: string) => void>();
  const gate = new DatafeedGate(() => Date.now(), warn);
  const pass = () => {
    const feed = new FakeDatafeed();
    const passed = gate.pass(feed);
    const resolve = (signal = new AbortController().signal) => passed.resolveSymbol('AAPL', signal);
    return { feed, passed, resolve };
  };
  /** Passes this many datafeeds at once. */
  const change = (times: number) => Array.from({ length: times }, pass);
  /** What a loop does: four free changes, then one at the end of each pause. The next one waits longer than these. */
  const loop = async (...pauses: number[]) => {
    change(4);
    for (const pause of pauses) {
      void pass().resolve();
      await vi.advanceTimersByTimeAsync(pause * SECOND);
    }
  };
  return { warn, pass, change, loop };
}

test('four changes in 10 s pass untouched, the fifth waits 1 s, then 2, 4 ... 30', async () => {
  const { pass, change } = setup();
  for (const { feed, passed } of change(4)) {
    expect(passed).toBe(feed);
  }
  for (const pause of [1, 2, 4, 8, 16, 30, 30]) {
    const { feed, resolve } = pass();
    const resolved = resolve();
    await vi.advanceTimersByTimeAsync(pause * SECOND - 1);
    expect(feed.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(feed.calls).toEqual(['resolve AAPL']);
    expect(await resolved).toBe(feed.info);
  }
});

test('many changes at once wait for one pause and not for one each', async () => {
  const { change } = setup();
  const { feed, resolve } = change(10).at(-1)!;
  void resolve();
  await vi.advanceTimersByTimeAsync(SECOND);
  expect(feed.calls).toEqual(['resolve AAPL']);
});

test('a page that renders more often than the pauses last: the newest datafeed still gets its turn after each', async () => {
  const { pass } = setup();
  const start = Date.now();
  const asked: number[] = [];
  for (let i = 0; i < 240; i++) {
    const { feed, resolve } = pass();
    const controller = new AbortController();
    resolve(controller.signal).catch(() => {});
    await vi.advanceTimersByTimeAsync(SECOND / 2);
    if (feed.calls.length) {
      asked.push((Date.now() - start) / SECOND);
    }
    controller.abort(); // the chart has a newer one
  }
  // Each half second begins with a change and ends with a look at the calls.
  expect(asked).toEqual([0.5, 1, 1.5, 2, 3, 5, 9, 17, 33, 63, 93]);
});

test('a page that renders just before each pause ends: its turn is not skipped', async () => {
  const { pass } = setup();
  const start = Date.now();
  const asked: number[] = [];
  let controller = new AbortController();
  for (let i = 0; i < 100; i++) {
    controller.abort(); // the chart gets a newer one
    controller = new AbortController();
    const { feed, resolve } = pass();
    const at = (Date.now() - start) / SECOND;
    resolve(controller.signal).catch(() => {});
    await vi.advanceTimersByTimeAsync(SECOND - 1);
    // The second is over for the page, but not for the timer that waits for it.
    vi.setSystemTime(Date.now() + 1);
    if (feed.calls.length) {
      asked.push(at);
    }
  }
  // Every pause ends with a request, at most one change later.
  expect(asked).toEqual([0, 1, 2, 3, 5, 8, 13, 22, 39, 70]);
});

test('the warning comes once', () => {
  const { warn, change } = setup();
  change(4);
  expect(warn).not.toHaveBeenCalled();
  change(1);
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/"datafeed" has changed 5 times within 10 seconds, .*wait/),
  );
  change(5);
  vi.advanceTimersByTime(100 * SECOND);
  change(5);
  expect(warn).toHaveBeenCalledTimes(1);
});

test('an aborted wait makes no request', async () => {
  const { pass, change } = setup();
  change(4);
  const { feed, resolve } = pass();
  const controller = new AbortController();
  const waiting = expect(resolve(controller.signal)).rejects.toThrow('gone');
  controller.abort(new Error('gone'));
  await waiting;
  expect(vi.getTimerCount()).toBe(0);
  await expect(resolve(controller.signal)).rejects.toThrow('gone');
  await vi.advanceTimersByTimeAsync(60 * SECOND);
  expect(feed.calls).toEqual([]);
});

test('after 10 quiet seconds the next change passes at once', async () => {
  const { pass, change } = setup();
  change(5);
  vi.advanceTimersByTime(10 * SECOND - 1);
  const early = pass();
  expect(early.passed).not.toBe(early.feed);
  vi.advanceTimersByTime(10 * SECOND);
  // From the beginning: four are free again, and the pauses start with one second.
  for (const { feed, passed } of change(4)) {
    expect(passed).toBe(feed);
  }
  const { feed, resolve } = pass();
  void resolve();
  await vi.advanceTimersByTimeAsync(SECOND);
  expect(feed.calls).toEqual(['resolve AAPL']);
});

test('a pause is no quiet time: a loop that it slows down stays slow', async () => {
  const { pass, loop } = setup();
  await loop(1, 2, 4, 8, 16);
  void pass().resolve(); // waits 30 s
  await vi.advanceTimersByTimeAsync(32 * SECOND);
  const { feed, passed } = pass();
  expect(passed).not.toBe(feed);
  vi.advanceTimersByTime(60 * SECOND);
  const later = pass();
  expect(later.passed).toBe(later.feed);
});

test('changes that are not frequent never wait, however many there are', () => {
  const { warn, pass, change } = setup();
  for (let i = 0; i < 20; i++) {
    const { feed, passed } = pass();
    expect(passed).toBe(feed);
    vi.advanceTimersByTime(2.5 * SECOND); // the fifth one comes 10 s after the first
  }
  expect(warn).not.toHaveBeenCalled();
  // The last three of them still count.
  const [first, second] = change(2);
  expect(first!.passed).toBe(first!.feed);
  expect(second!.passed).not.toBe(second!.feed);
  expect(warn).toHaveBeenCalledTimes(1);
});

test('only the time since the change counts: another symbol during the pause waits for the rest, a later one not', async () => {
  const { pass, loop } = setup();
  await loop(1, 2);
  const { feed, resolve } = pass(); // waits 4 s
  await vi.advanceTimersByTimeAsync(3 * SECOND);
  void resolve();
  await vi.advanceTimersByTimeAsync(SECOND - 1);
  expect(feed.calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(feed.calls).toHaveLength(1);
  await resolve();
  expect(feed.calls).toHaveLength(2);
});

test('everything else reaches the datafeed, as methods of its own', async () => {
  const { pass, change } = setup();
  change(4);
  const { feed, passed } = pass();
  feed.pages = [[]];
  const request = { symbol: feed.info as SymbolInfo, interval: '1D' as Interval, limit: 10 };
  const { signal } = new AbortController();
  expect(await passed.getBars({ ...request, before: 5 }, signal)).toEqual([]);
  expect(feed.signals).toEqual([signal]);
  const handlers = { onBar() {}, onDisconnect() {}, onReconnect() {} };
  passed.subscribeBars(request, handlers)();
  expect(feed.handlers).toEqual([handlers]);
  expect(feed.calls).toEqual(['bars before 5', 'subscribe', 'unsubscribe']);
});

test('the time that a datafeed may take for an answer stays', () => {
  const gate = new DatafeedGate(
    () => Date.now(),
    () => {},
  );
  const feed: LimitedDatafeed = Object.assign(new FakeDatafeed(), { [ANSWER_LIMIT]: 600_000 });
  const passed = Array.from({ length: 5 }, () => gate.pass(feed)).at(-1) as LimitedDatafeed;
  expect(passed).not.toBe(feed);
  expect(passed[ANSWER_LIMIT]).toBe(600_000);
});
