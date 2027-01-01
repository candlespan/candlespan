import { plain } from '../json.ts';
import { ChartError, type Interval, type SymbolInfo, type TradingHours } from '../types.ts';
import { readDelayed } from './delayed.ts';

/** Returns null for usable symbol info, otherwise the reason. */
export function checkSymbol(info: SymbolInfo): string | null {
  if (typeof info !== 'object' || info === null) {
    return 'symbol info must be an object';
  }
  if (typeof info.id !== 'string' || !info.id) {
    return `id must be a string that is not empty, got ${typeof info.id} ${String(info.id)}`;
  }
  if (typeof info.name !== 'string') {
    return `name must be a string, got ${typeof info.name}`;
  }
  if (!Number.isFinite(info.tickSize) || info.tickSize <= 0) {
    return `tickSize must be a number above 0, got ${typeof info.tickSize} ${info.tickSize}`;
  }
  if (!Array.isArray(info.intervals)) {
    return 'intervals must be an array';
  }
  // Intl takes undefined to mean the local timezone.
  if (typeof info.timezone !== 'string') {
    return 'timezone must be a string';
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: info.timezone });
  } catch {
    return `unknown timezone "${info.timezone}"`;
  }
  return null;
}

export const notOffered = ({ id, intervals }: SymbolInfo, interval: Interval) =>
  new ChartError('interval-unavailable', `"${interval}" is not in the intervals of "${id}": ${intervals.join(', ')}`);

/** For the chart, its modules and the page. The datafeed gets its own object back, and may write into that. */
export function copySymbol({
  id,
  name,
  tickSize,
  timezone,
  intervals,
  currency,
  delayed,
  hours,
}: SymbolInfo): SymbolInfo {
  const copy: SymbolInfo = { id, name, tickSize, timezone, intervals: Object.freeze([...intervals]) };
  // Only a word in a row, so a wrong one is no reason to show no prices.
  if (typeof currency === 'string' && currency !== '') {
    copy.currency = currency;
  }
  const late = readDelayed(delayed);
  if (late) {
    copy.delayed = late;
  }
  const copied = copyHours(hours);
  if (copied) {
    copy.hours = copied;
  }
  return Object.freeze(copy);
}

/** Null for none, and for what JSON does not have. Who uses them checks what they say. */
function copyHours(hours: unknown): TradingHours | null {
  try {
    return plain(hours) as TradingHours;
  } catch {
    return null;
  }
}
