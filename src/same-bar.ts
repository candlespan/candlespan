import type { Bar } from './types.ts';

/** Whether they differ in nothing but `closed`. The same object is not read: there can be 100,000 bars with every price. */
export const samePricesAndVolume = (a: Bar, b: Bar | undefined): boolean =>
  a === b ||
  (b !== undefined &&
    a.time === b.time &&
    a.close === b.close &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.volume === b.volume);

/** Every bar but the last is closed. */
const isClosed = (bars: readonly Bar[], i: number) => i < bars.length - 1 || bars[i]!.closed === true;

/** Whether bar `i` of one list is bar `j` of the other, also in that it changes no more: an indicator can see that. */
export const isSameAt = (a: readonly Bar[], i: number, b: readonly Bar[], j: number): boolean =>
  samePricesAndVolume(a[i]!, b[j]) && isClosed(a, i) === isClosed(b, j);
