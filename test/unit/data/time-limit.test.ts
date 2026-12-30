import { getEventListeners } from 'node:events';
import { expect, test, vi } from 'vitest';
import { inTime } from '../../../src/data/time-limit.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

test('a call has as long as it was given, and an answer leaves no timer', async () => {
  const clock = new FakeClock();
  const { signal } = new AbortController();
  let own!: AbortSignal;
  const late = inTime(30_000, (each) => ((own = each), new Promise(() => {})), signal, clock);
  clock.advance(29_999);
  expect(own.aborted).toBe(false);
  clock.advance(1);
  await expect(late).rejects.toThrow('no answer within 30 seconds');
  expect(own.aborted).toBe(true);
  expect([await inTime(30_000, () => 'at once', signal, clock), clock.waiting]).toEqual(['at once', 0]);
});

test('who has left asks for nothing', async () => {
  const clock = new FakeClock();
  const call = vi.fn<() => string>(() => 'bars');
  await expect(inTime(30_000, call, AbortSignal.abort(new Error('gone')), clock)).rejects.toThrow('gone');
  expect([call.mock.calls.length, clock.waiting]).toEqual([0, 0]);
});

test('a call that fails or is late leaves nothing at the signal, and one with an answer is still told of its end', async () => {
  const clock = new FakeClock();
  const chart = new AbortController();
  const listeners = () => getEventListeners(chart.signal, 'abort').length;
  await expect(inTime(30_000, () => Promise.reject(new Error('down')), chart.signal, clock)).rejects.toThrow('down');
  const late = inTime(30_000, () => new Promise(() => {}), chart.signal, clock);
  clock.advance(30_000);
  await expect(late).rejects.toThrow('no answer');
  expect(listeners()).toBe(0);
  let own!: AbortSignal;
  await inTime(30_000, (each) => void (own = each), chart.signal, clock);
  chart.abort();
  expect(own.aborted).toBe(true);
});
