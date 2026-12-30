import type { Bar } from '../../src/types.ts';

export function bar(time: number, close = 10): Bar {
  return { time, open: close, high: close, low: close, close };
}

export function generateBars(
  count: number,
  { start = Date.UTC(2026, 0, 1), step = 60_000, seed = 1 }: { start?: number; step?: number; seed?: number } = {},
): Bar[] {
  // Park-Miller: the state must stay in 1..2147483646.
  let state = (Math.abs(Math.trunc(seed)) % 2147483646) + 1;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const cents = (value: number) => Math.round(value * 100) / 100;

  let close = 100;
  return Array.from({ length: count }, (_, i) => {
    const open = close;
    close = cents(Math.max(1, open + (random() - 0.5) * 2));
    return {
      time: start + i * step,
      open,
      high: cents(Math.max(open, close) + random()),
      low: cents(Math.min(open, close) - random() / 2),
      close,
      volume: Math.round(random() * 10_000),
    };
  });
}

/** Whole prices: many equal highs and lows, bars without a height, moves of nothing, and bars without a trade. */
export const coarse = (bars: readonly Bar[]): Bar[] =>
  bars.map(({ time, open, high, low, close, volume }) => ({
    time,
    open: Math.round(open),
    high: Math.round(high),
    low: Math.round(low),
    close: Math.round(close),
    volume: volume! < 3000 ? 0 : volume!,
  }));
