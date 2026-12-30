import type { Bar, Interval, SymbolInfo } from '@candlespan/core';

// The market of bars.csv. Change it together with the file.
export const symbol: SymbolInfo = {
  id: 'ACME',
  name: 'ACME',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['15m'],
};
export const interval: Interval = '15m';

/** Reads lines of time,open,high,low,close,volume. The first line names them, and a time is one that Date understands. */
export function barsOf(csv: string): Bar[] {
  const lines = csv.trim().split(/\r?\n/).slice(1);
  return lines.map((line) => {
    const [time, ...values] = line.split(',');
    const [open, high, low, close, volume] = values.map(Number) as [number, number, number, number, number];
    return { time: Date.parse(time!), open, high, low, close, volume, closed: true };
  });
}
