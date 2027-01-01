import { reasonOf } from '../../reason-of.ts';
import { isObject } from '../../tell-page.ts';
import type { Bar } from '../../types.ts';
import { tickAt, volumeOf, type Spans } from './profile.ts';

/** What the sum of a detail can differ from the volume of its bar by, as a part of it: servers round. */
const ROUNDED = 1e-6;

const priceOf = (price: unknown): number => {
  if (Number.isFinite(price)) {
    return price as number;
  }
  throw new TypeError(`a price must be a number, got ${String(price)}`);
};

const amountOf = (volume: unknown): number => {
  if (Number.isFinite(volume) && (volume as number) >= 0) {
    return volume as number;
  }
  throw new TypeError(`"volume" must be 0 or more, got ${String(volume)}`);
};

/** What a source says about the inside of `bar`, in ticks. Null if it has nothing. Throws for what cannot be true. */
export function readDetail(detail: unknown, bar: Bar, tickSize: number): Spans | null {
  const { prices, bars } = detail as { prices?: unknown; bars?: unknown };
  const isByPrice = prices !== undefined;
  if (isByPrice && bars !== undefined) {
    throw new TypeError('it has "prices" and "bars"');
  }
  const parts = isByPrice ? prices : bars;
  if (!Array.isArray(parts)) {
    throw new TypeError('it needs a list "prices" or "bars"');
  }
  if (!parts.length) {
    return null;
  }
  const [lowest, highest] = [tickAt(bar.low, tickSize), tickAt(bar.high, tickSize)];
  const spans = new Float64Array(parts.length * 3);
  let total = 0;
  for (const [i, part] of (parts as readonly unknown[]).entries()) {
    if (!isObject(part)) {
      throw new TypeError(`entry ${i} is no object`);
    }
    const { price, low, high, volume } = part as Record<string, unknown>;
    // Of one that has both nobody knows which counts.
    if (isByPrice ? low !== undefined || high !== undefined : price !== undefined) {
      throw new TypeError(`entry ${i} has both "price" and "low" or "high"`);
    }
    const [lower, upper] = isByPrice ? [priceOf(price), priceOf(price)] : [priceOf(low), priceOf(high)];
    const [from, to] = [tickAt(lower, tickSize), tickAt(upper, tickSize)];
    if (!(from >= lowest && from <= to && to <= highest)) {
      throw new RangeError(
        `entry ${i} is at ${lower}${isByPrice ? '' : ` to ${upper}`}, and the bar at ${bar.low} to ${bar.high}`,
      );
    }
    const amount = amountOf(volume);
    spans.set([from, to, amount], i * 3);
    total += amount;
  }
  const known = volumeOf(bar);
  if (known !== undefined && Math.abs(total - known) > ROUNDED * Math.max(total, known)) {
    throw new RangeError(`its volume is ${total}, and that of the bar ${known}`);
  }
  return { spans, isByPrice };
}

/** By the time of the bar. Tells `reject` why an entry cannot be read, and the others count. Of two for one bar neither does. */
export function readAnswer(
  answer: unknown,
  asked: ReadonlyMap<number, Bar>,
  tickSize: number,
  reject: (why: Error) => void,
): Map<number, Spans | null> {
  if (!Array.isArray(answer)) {
    throw new TypeError('it must be a list');
  }
  const read = new Map<number, Spans | null>();
  const seen = new Set<number>();
  for (const detail of answer as readonly unknown[]) {
    const time = isObject(detail) ? (detail as { time?: unknown }).time : undefined;
    const bar = asked.get(time as number);
    try {
      if (!bar) {
        throw new RangeError('nobody has asked for it');
      }
      if (seen.has(bar.time)) {
        read.delete(bar.time);
        throw new RangeError('it is there twice');
      }
      seen.add(bar.time);
      read.set(bar.time, readDetail(detail, bar, tickSize));
    } catch (cause) {
      reject(new Error(`the entry with the time ${String(time)}: ${reasonOf(cause)}`, { cause }));
    }
  }
  return read;
}
