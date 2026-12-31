import type { Logarithm } from '../module-types.ts';
import type { Bar } from '../types.ts';
import { priceTicks } from './price-labels.ts';

export interface PriceRange {
  min: number;
  max: number;
}

/** No logarithmic range begins below this share of a tick. At 0.5 an order at the lower edge could be sent at 0. */
export const LOWEST = 0.51;
/** How far beyond the prices a hand can take a logarithmic range, as a factor. */
const FARTHEST = 1e6;

/** Where a price stands on a scale. On a linear one that is the price, and a logarithm is asked only for what it can have. */
const placeOf = (price: number, logarithm: Logarithm | null) =>
  !logarithm ? price : price > 0 && price < Infinity ? logarithm.to(price) : NaN;

/** The opposite. */
const priceAt = (place: number, logarithm: Logarithm | null) =>
  !logarithm ? place : Number.isFinite(place) ? logarithm.from(place) : NaN;

const lifted = (range: PriceRange, tickSize: number) =>
  range.min < LOWEST * tickSize ? { min: LOWEST * tickSize, max: range.max } : range;

/** The range as it can stand on this scale, null for one that cannot. A linear scale takes every one. */
export function placed(range: PriceRange, logarithm: Logarithm | null, tickSize: number): PriceRange | null {
  if (!logarithm) {
    return range;
  }
  if (!(range.min > 0)) {
    return null;
  }
  const own = lifted(range, tickSize);
  const size = placeOf(own.max, logarithm) - placeOf(own.min, logarithm);
  return own.max > own.min && size > 0 && size < Infinity ? own : null;
}

/**
 * Covers the bars and, if given, another range. `margin` is the room above and below, as a share of all that, and on a
 * logarithm as a share of the height. `free` is the share of the whole range that has to be left above, if that is more.
 */
export function autoRange(
  bars: readonly Bar[],
  from: number,
  to: number,
  tickSize: number,
  margin: number,
  other: PriceRange | null = null,
  logarithm: Logarithm | null = null,
  free = 0,
): PriceRange {
  let min = Infinity;
  let max = -Infinity;
  for (let i = from; i <= to; i++) {
    min = Math.min(min, bars[i]!.low);
    max = Math.max(max, bars[i]!.high);
  }
  // Far more than a float error. Not half a tick: prices from before a split can be finer than that.
  const tiny = Math.max(Math.abs(min), Math.abs(max), tickSize) * 1e-9;
  const still = max - min <= tiny;
  if (other) {
    min = Math.min(min, other.min);
    max = Math.max(max, other.max);
  }
  // An average of equal prices that is off by less than half a tick is no move either.
  const flat = still && max - min <= Math.max(tickSize / 2, tiny);
  const around = Math.max(10 * tickSize, tiny); // the room of a flat price
  const above = (size: number, room: number) => Math.max(room, ((size + room) * free) / (1 - free));
  if (!logarithm) {
    const room = flat ? around : (max - min) * margin;
    return { min: min - room, max: max + above(max - min, room) };
  }
  const [bottom, top] = [placeOf(min, logarithm), placeOf(max, logarithm)];
  const room = flat ? placeOf(max + around, logarithm) - top : (top - bottom) * margin;
  return lifted(
    { min: priceAt(bottom - room, logarithm), max: priceAt(top + above(top - bottom, room), logarithm) },
    tickSize,
  );
}

/** What a hand can reach: `auto` is the range that fits the prices. */
interface Limits {
  auto: PriceRange;
  tickSize: number;
}

/**
 * The smallest range by hand: a few ticks, but not more than what fits the prices or what is there now, or a zoom in
 * would be one out.
 */
const smallest = (center: number, now: PriceRange, { auto, tickSize }: Limits) =>
  Math.max(Math.min(5 * tickSize, auto.max - auto.min, now.max - now.min), Math.abs(center) * 1e-12);

/** Keeps a hand-scaled range drawable: not too small, bounded, and never NaN. */
function limited(range: PriceRange, now: PriceRange, limits: Limits): PriceRange {
  const { auto, tickSize } = limits;
  if (!Number.isFinite(range.min) || !Number.isFinite(range.max)) {
    return auto;
  }
  const center = (range.min + range.max) / 2;
  const min = smallest(center, now, limits);
  const max = Math.max(1000 * (auto.max - auto.min), 100 * Math.abs(center), 1000 * tickSize);
  const span = range.max - range.min;
  const size = Math.min(max, Math.max(min, span));
  return size === span ? range : { min: center - size / 2, max: center + size / 2 };
}

/**
 * The price scale of one pane: the only thing that turns a value into a height and back. Heights are CSS pixels from
 * the top of the pane. A value without a place on the logarithm has none, and gives NaN.
 */
export class PriceAxis {
  readonly range: PriceRange;
  readonly height: number;
  readonly logarithm: Logarithm | null;
  private readonly bottom: number; // the places of the ends
  private readonly top: number;

  constructor(range: PriceRange, height: number, logarithm: Logarithm | null = null) {
    this.range = range;
    this.height = height;
    this.logarithm = logarithm;
    this.bottom = placeOf(range.min, logarithm);
    this.top = placeOf(range.max, logarithm);
  }

  /** False once its logarithm has failed: then nothing has a place any more. */
  get works(): boolean {
    return placed(this.range, this.logarithm, 0) !== null;
  }

  y(value: number): number {
    return ((this.top - placeOf(value, this.logarithm)) / (this.top - this.bottom)) * this.height;
  }

  value(y: number): number {
    return priceAt(this.top - (y / this.height) * (this.top - this.bottom), this.logarithm);
  }

  /** Multiples of `step`, at least `spacing` pixels apart. */
  ticks(step: number, spacing: number): number[] {
    const { range, height, logarithm } = this;
    if (!logarithm) {
      return priceTicks(range, height, step, spacing);
    }
    return logarithm.ticks(range, height, step, spacing, 0).filter((tick) => tick >= range.min && tick <= range.max);
  }

  with({ range = this.range, height = this.height }: { range?: PriceRange; height?: number }): PriceAxis {
    return new PriceAxis(range, height, this.logarithm);
  }

  /** The range after a drag. dy > 0 moves the picture down. */
  moved(dy: number, limits: Limits): PriceRange {
    const shift = (dy / this.height) * (this.top - this.bottom);
    const [bottom, top] = [this.bottom + shift, this.top + shift];
    return this.logarithm ? this.reachable(bottom, top, limits) : { min: bottom, max: top };
  }

  /** The range after a zoom around its middle, limited so that it stays drawable. */
  scaled(factor: number, limits: Limits): PriceRange {
    const { bottom, top, logarithm } = this;
    const center = (bottom + top) / 2;
    const half = ((top - bottom) / 2) * factor;
    if (!logarithm) {
      return limited({ min: center - half, max: center + half }, this.range, limits);
    }
    // The smallest range with the same middle.
    const middle = priceAt(center, logarithm);
    const size = smallest(middle, this.range, limits);
    const max = size / 2 + Math.hypot(size / 2, middle);
    const [low, high] = [placeOf(max - size, logarithm), placeOf(max, logarithm)];
    return 2 * half < high - low
      ? this.reachable(low, high, limits)
      : this.reachable(center - half, center + half, limits);
  }

  /** Moved back with its height, or as high as possible. All in places: one that is finite can be a price that is not. */
  private reachable(bottom: number, top: number, { auto, tickSize }: Limits): PriceRange {
    const lowest = placeOf(Math.max(auto.min / FARTHEST, LOWEST * tickSize), this.logarithm);
    const highest = placeOf(auto.max * FARTHEST, this.logarithm);
    const size = Math.min(top - bottom, highest - lowest);
    const start = Math.min(highest - size, Math.max(lowest, bottom));
    const range = { min: priceAt(start, this.logarithm), max: priceAt(start + size, this.logarithm) };
    return [bottom, top, range.min, range.max].every(Number.isFinite) ? range : auto;
  }
}
