import type { Bar, Interval } from '../src/types.ts';

// Binance writes days and weeks in lower case. `m` is a minute and `M` a month on both sides.
export const binanceInterval = (interval: Interval) => interval.replace(/[DW]$/, (unit) => unit.toLowerCase());

// Number('') and Number(null) are 0, which would be a wrong price. NaN is rejected further on.
const decimal = (value: unknown) => (typeof value === 'string' && value.trim() ? Number(value) : NaN);

export function toBar(time: unknown, open: unknown, high: unknown, low: unknown, close: unknown, volume: unknown): Bar {
  return {
    time: typeof time === 'number' ? time : NaN,
    open: decimal(open),
    high: decimal(high),
    low: decimal(low),
    close: decimal(close),
    volume: decimal(volume),
  };
}
