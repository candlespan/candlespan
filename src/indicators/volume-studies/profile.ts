// How much was traded at which price, in rows of whole ticks.
import { toTick } from '../../scale/price-labels.ts';
import type { Bar } from '../../types.ts';
import type { Profile } from './types.ts';

/** What a sum can be wrong by, as a part of all volume. */
const FLOAT_ERROR = 1e-12;

/** The number of the nearest tick, a half goes up. NaN beyond the whole numbers that a computer can count. */
export function tickAt(price: number, tickSize: number): number {
  const ticks = price / tickSize;
  const below = Math.floor(ticks);
  // 0.285 / 0.01 is a little less than 28.5. Of a large number that little is more than a half, and a whole one has to stay.
  const nearest = below + (ticks - below >= 0.5 - Math.min(0.25, Math.abs(ticks) * 2 ** -50) ? 1 : 0) + 0; // and no -0
  return Number.isSafeInteger(nearest) ? nearest : NaN;
}

/** Undefined for a bar without a volume, and for one that no market can have. */
export const volumeOf = ({ volume }: Bar): number | undefined =>
  Number.isFinite(volume) && volume! >= 0 ? volume : undefined;

/** What was traded in a bar, by price: three numbers each, the lowest tick, the highest one and the volume. */
export interface Spans {
  readonly spans: Float64Array;
  /** Each of them at one price, as it was traded. Otherwise from smaller bars. */
  readonly isByPrice: boolean;
}

/** Volume in rows of `size` ticks, from the tick `first` to `last`. The last row can be shorter. */
export class Rows {
  readonly first: number;
  readonly last: number;
  readonly size: number;
  total = 0;
  bars = 0;
  /** Of the bars, those whose volume is known. */
  covered = 0;
  /** And those whose volume is known by price. */
  byPrice = 0;
  private readonly parts: Float64Array;
  /** What a row has more than the one before it. So a bar over many rows costs as much as one over two. */
  private readonly steps: Float64Array;
  /** The same for how many bars go through it. */
  private readonly through: Int32Array;

  constructor(first: number, last: number, size: number) {
    this.first = first;
    this.last = last;
    this.size = size;
    const count = Math.floor((last - first) / size) + 1;
    this.parts = new Float64Array(count);
    this.steps = new Float64Array(count + 1);
    this.through = new Int32Array(count + 1);
  }

  /** `low` and `high` are ticks, both included. */
  add(low: number, high: number, volume: number): void {
    if (!volume) {
      return;
    }
    const { first, size, parts, steps, through } = this;
    const each = volume / (high - low + 1);
    const from = Math.floor((low - first) / size);
    const to = Math.floor((high - first) / size);
    this.total += volume;
    if (from === to) {
      return void (parts[from]! += volume);
    }
    parts[from]! += (first + (from + 1) * size - low) * each;
    parts[to]! += (high - first - to * size + 1) * each;
    steps[from + 1]! += size * each;
    steps[to]! -= size * each;
    through[from + 1]!++;
    through[to]!--;
  }

  addBar(bar: Bar, tickSize: number, detail: Spans | null = null): void {
    this.bars++;
    if (detail) {
      const { spans, isByPrice } = detail;
      this.covered++;
      if (isByPrice) {
        this.byPrice++;
      }
      for (let i = 0; i < spans.length; i += 3) {
        this.add(spans[i]!, spans[i + 1]!, spans[i + 2]!);
      }
      return;
    }
    const volume = volumeOf(bar);
    if (volume === undefined) {
      return;
    }
    this.covered++;
    this.add(tickAt(bar.low, tickSize), tickAt(bar.high, tickSize), volume);
  }

  amounts(): Float64Array {
    let [level, count] = [0, 0];
    return this.parts.map((part, i) => {
      count += this.through[i]!;
      // Taking away what was added leaves a rest, which must not look like a trade.
      level = count ? Math.max(0, level + this.steps[i]!) : 0;
      return part + level;
    });
  }
}

/** Null without bars, and for prices that cannot be counted in ticks. Every bar needs a place, also one without a volume. */
export function countRows(
  bars: readonly Bar[],
  from: number,
  to: number,
  tickSize: number,
  rows: number,
  detailOf?: (i: number) => Spans | null,
): Rows | null {
  let [low, high] = [Infinity, -Infinity];
  for (let i = from; i <= to; i++) {
    low = Math.min(low, bars[i]!.low);
    high = Math.max(high, bars[i]!.high);
  }
  const [first, last] = [tickAt(low, tickSize), tickAt(high, tickSize)];
  if (!(first <= last)) {
    return null;
  }
  const counted = new Rows(first, last, Math.ceil((last - first + 1) / rows));
  for (let i = from; i <= to; i++) {
    counted.addBar(bars[i]!, tickSize, detailOf?.(i));
  }
  return counted;
}

export interface Levels {
  readonly point: number;
  /** The first and the last row of the value area. */
  readonly low: number;
  readonly high: number;
}

/** The fullest row, and the rows around it that have `share` percent of the volume. Null if nothing was traded. */
export function levelsIn(amounts: ArrayLike<number>, share: number, middle = (amounts.length - 1) / 2): Levels | null {
  let total = 0;
  for (let i = 0; i < amounts.length; i++) {
    total += amounts[i]!;
  }
  if (!total) {
    return null;
  }
  const isMore = (one: number, other: number) => one - other > total * FLOAT_ERROR;
  let point = 0;
  for (let i = 1; i < amounts.length; i++) {
    const [amount, most] = [amounts[i]!, amounts[point]!];
    if (isMore(amount, most) || (!isMore(most, amount) && Math.abs(i - middle) < Math.abs(point - middle))) {
      point = i;
    }
  }
  let [low, high, sum] = [point, point, amounts[point]!];
  while (isMore((total * share) / 100, sum)) {
    const [below, above] = [amounts[low - 1] ?? -Infinity, amounts[high + 1] ?? -Infinity];
    if (below === above && below === -Infinity) {
      break;
    }
    sum += isMore(above, below) ? amounts[++high]! : amounts[--low]!;
  }
  return { point, low, high };
}

/** For the picture and the page. `share`: of the value area, in percent. */
export function profileOf(counted: Rows, tickSize: number, share: number): Omit<Profile, 'from' | 'to' | 'open'> {
  const { first, last, size, total, bars, covered, byPrice } = counted;
  const amounts = counted.amounts();
  const priceOf = (tick: number) => toTick(tick * tickSize, tickSize);
  const rows = Array.from(amounts, (volume, i) => ({
    low: priceOf(first + i * size),
    high: priceOf(Math.min(last, first + (i + 1) * size - 1)),
    volume,
  }));
  // Of a part nobody knows where most of it was.
  const levels = covered === bars ? levelsIn(amounts, share, (last - first + 1 - size) / 2 / size) : null;
  return {
    rows,
    total,
    bars,
    covered,
    byPrice,
    point: levels && rows[levels.point]!,
    area: levels && { low: rows[levels.low]!.low, high: rows[levels.high]!.high },
  };
}

/** The price in the middle of a row, the lower one of two. */
export const middleOf = ({ low, high }: { readonly low: number; readonly high: number }, tickSize: number): number =>
  toTick(
    tickAt(low, tickSize) * tickSize + Math.floor((tickAt(high, tickSize) - tickAt(low, tickSize)) / 2) * tickSize,
    tickSize,
  );
