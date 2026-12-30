import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RetryTimers } from '../../../src/data/retry-timers.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test('delays grow per kind up to 30 s', () => {
  const timers = new RetryTimers<'a' | 'b'>();
  const run = vi.fn();
  for (const delay of [1, 2, 4, 8, 16, 30, 30]) {
    timers.schedule('a', run);
    vi.advanceTimersByTime(delay * 1000 - 1);
    const before = run.mock.calls.length;
    vi.advanceTimersByTime(1);
    expect(run.mock.calls.length).toBe(before + 1);
  }
  timers.schedule('b', run);
  vi.advanceTimersByTime(1000);
  expect(run).toHaveBeenCalledTimes(8);
});

test('reset() cancels the retry and restarts the delays', () => {
  const timers = new RetryTimers<'a'>();
  const run = vi.fn();
  timers.schedule('a', run);
  expect(timers.failed('a')).toBe(true);
  timers.reset('a');
  expect(timers.failed('a')).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  timers.schedule('a', run);
  vi.advanceTimersByTime(1000);
  expect(run).toHaveBeenCalledTimes(1);
});

test('clear() drops everything', () => {
  const timers = new RetryTimers<'a' | 'b'>();
  const run = vi.fn();
  timers.schedule('a', run);
  timers.schedule('b', run);
  timers.clear();
  vi.advanceTimersByTime(30_000);
  expect(run).not.toHaveBeenCalled();
  expect(timers.failed('a')).toBe(false);
});

test('a new retry of a kind takes the place of the pending one', () => {
  const timers = new RetryTimers<'a'>();
  const [first, second] = [vi.fn(), vi.fn()];
  timers.schedule('a', first);
  timers.schedule('a', second);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(2000);
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
});
