import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMarket } from '../../../examples/gallery/made-up-market.ts';
import type { Bar } from '../../../src/types.ts';

const STEP = 5000;
const signal = new AbortController().signal;

beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 2, 13, 19, 30) }));
afterEach(() => void vi.useRealTimers());

test('a page in the background, whose timers run once a minute, misses no bar', async () => {
  const { datafeed, stop } = createMarket({ seed: 7, start: 100 });
  const request = { symbol: await datafeed.resolveSymbol('ACME', signal), interval: '5s', limit: 1000 } as const;
  const first = (await datafeed.getBars(request, signal)).at(-1)!;
  const heard = new Map<number, Bar>();
  datafeed.subscribeBars(request, { onBar: (bar) => heard.set(bar.time, bar), onDisconnect() {}, onReconnect() {} });
  for (let minute = 0; minute < 3; minute++) {
    vi.setSystemTime(Date.now() + 60_000); // without the timers of that minute
    vi.advanceTimersToNextTimer();
  }
  stop();

  const live = [...heard.values()];
  expect(live.map(({ time }) => time)).toEqual(Array.from({ length: 37 }, (_, i) => first.time + i * STEP));
  expect(live.map(({ closed }) => closed)).toEqual([...Array<boolean>(36).fill(true), false]);
  // Prices go on where the bar before has closed, and they move.
  expect(live.slice(1).map(({ open }) => open)).toEqual(live.slice(0, -1).map(({ close }) => close));
  expect(live.filter(({ high, low }) => high > low).length).toBeGreaterThan(30);
  expect((await datafeed.getBars(request, signal)).slice(-37)).toEqual(live);
});
