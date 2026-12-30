// The made-up prices of the quick start, run as they stand in the documents. docs.test.ts compares the copies for the frameworks with the README.
import { transform } from 'sucrase';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Bar, Datafeed, Interval } from '../../src/types.ts';
import { documents } from '../helpers/documents.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function feedOf(page: string): Datafeed {
  const { text } = documents.find(({ path }) => path === page)!;
  const [code] = /\/\/ Made-up prices.*?(?=\n *createChart\()/s.exec(text)!;
  return new Function(`${transform(code, { transforms: ['typescript'] }).code}; return datafeed`)() as Datafeed;
}

test.each(
  ['README.md', 'docs/javascript.md'].flatMap((page) => [
    { page, interval: '1m' as Interval, span: 60_000 },
    { page, interval: '1h' as Interval, span: 3_600_000 },
  ]),
)('$page, $interval: a bar that has closed is on a live chart as after a reload', async ({ page, interval, span }) => {
  const { signal } = new AbortController();
  const start = 500_000 * span;
  vi.setSystemTime(start + span - 2500);
  const feed = feedOf(page);
  const symbol = await feed.resolveSymbol('DEMO', signal);
  const sent: Bar[] = [];
  const stop = feed.subscribeBars(
    { symbol, interval },
    { onBar: (bar) => void sent.push(bar), onDisconnect() {}, onReconnect() {} },
  );
  vi.advanceTimersByTime(5000);
  // A browser hardly runs the timers of a hidden page, so more than one bar can close between two calls.
  vi.setSystemTime(start + 4 * span + 500);
  vi.advanceTimersByTime(1000);
  stop();
  expect(vi.getTimerCount()).toBe(0);

  const times = sent.map(({ time }) => time);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  const live = [...new Map(sent.map((bar) => [bar.time, bar])).values()];
  expect(live).toEqual(await feed.getBars({ symbol, interval, limit: 5 }, signal));
});
