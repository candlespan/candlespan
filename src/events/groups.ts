import type { Frame } from '../module-types.ts';
import { fromZoned } from '../scale/time-zone.ts';
import { countFirst } from '../time/count.ts';
import { readDate } from '../time/hours.ts';
import type { Place, When } from './periods.ts';
import type { ChartEvent } from './types.ts';

type Trade = ChartEvent<'trade'>;

/** An event and where it belongs. */
export interface Placed {
  readonly event: ChartEvent;
  /** By `instantOf`. */
  readonly time: number;
  /** Null: it has no date. */
  readonly place: Place | null;
}

export interface Counts {
  readonly total: number;
  readonly buys: number;
  readonly sells: number;
  /** Each once. */
  readonly kinds: readonly string[];
}

/** What belongs to one bar. */
export interface Slot {
  readonly index: number;
  /** Trades with a price in this bar. */
  readonly priced: readonly Placed[];
  /** The price of `priced`, if all of them have the same one and the same side. */
  readonly price: number | null;
  /** Everything else, for the row below the prices. */
  readonly row: readonly Placed[];
  readonly counts: { readonly priced: Counts; readonly row: Counts };
}

export interface EventIndex {
  /** In the order of a list. */
  readonly all: readonly Placed[];
  /** In the order of the bars. */
  readonly slots: readonly Slot[];
}

export const priceOnChart = ({ price, chartPrice }: Trade): number | null =>
  chartPrice === undefined ? price : chartPrice;

/** Null for one without a date. */
export function whenOf({ time }: ChartEvent): When | null {
  if (time === null) {
    return null;
  }
  return typeof time === 'string' ? { time: readDate(time)!, isDay: true } : { time, isDay: false };
}

/** To sort by: a day begins at midnight at the exchange, and what has no date comes last. */
export function instantOf(event: ChartEvent, timezone: string): number {
  const when = whenOf(event);
  return !when ? Infinity : when.isDay ? fromZoned(when.time, timezone) : when.time;
}

const NONE: Counts = { total: 0, buys: 0, sells: 0, kinds: [] };

function countsOf(placed: readonly Placed[]): Counts {
  if (!placed.length) {
    return NONE;
  }
  const sides = placed.map(({ event }) => (event.kind === 'trade' ? event.side : null));
  const count = (side: string) => sides.filter((each) => each === side).length;
  return {
    total: placed.length,
    buys: count('buy'),
    sells: count('sell'),
    kinds: [...new Set(placed.map(({ event }) => event.kind as string))],
  };
}

const add = (a: Counts, b: Counts): Counts => ({
  total: a.total + b.total,
  buys: a.buys + b.buys,
  sells: a.sells + b.sells,
  kinds: [...a.kinds, ...b.kinds.filter((kind) => !a.kinds.includes(kind))],
});

function slotOf(index: number, placed: readonly Placed[]): Slot {
  const isPriced = ({ event, place }: Placed) =>
    event.kind === 'trade' && priceOnChart(event) !== null && (place as { by: string }).by === 'period';
  const priced = placed.filter(isPriced);
  const row = placed.filter((each) => !isPriced(each));
  const [first] = priced as { event: Trade }[];
  const isOne = (priced as { event: Trade }[]).every(
    ({ event }) => event.side === first!.event.side && priceOnChart(event) === priceOnChart(first!.event),
  );
  return {
    index,
    priced,
    price: first && isOne ? priceOnChart(first.event) : null,
    row,
    counts: { priced: countsOf(priced), row: countsOf(row) },
  };
}

/** `events` of one symbol, only of kinds that are shown. All that a frame needs, so a frame never looks at a single one. */
export function indexOf(
  events: readonly ChartEvent[],
  order: readonly string[],
  timezone: string,
  placeOf: (when: When) => Place,
): EventIndex {
  const ranks = new Map(order.map((kind, i) => [kind, i]));
  const all = events
    .map((event): Placed => {
      const when = whenOf(event);
      return { event, time: instantOf(event, timezone), place: when && placeOf(when) };
    })
    .sort(
      (a, b) =>
        (a.time === b.time ? 0 : a.time - b.time) ||
        ranks.get(a.event.kind)! - ranks.get(b.event.kind)! ||
        (a.event.id < b.event.id ? -1 : 1),
    );
  const byBar = new Map<number, Placed[]>();
  for (const each of all) {
    const { place } = each;
    if (place === null || typeof place === 'string') {
      continue;
    }
    if (!byBar.has(place.index)) {
      byBar.set(place.index, []);
    }
    byBar.get(place.index)!.push(each);
  }
  return { all, slots: [...byBar].sort(([a], [b]) => a - b).map(([index, placed]) => slotOf(index, placed)) };
}

/** The smallest target for a finger, CSS pixels. No two signs stand nearer to each other than this. */
export const TARGET = 44;
/** Without a finger, two trades at their prices can stand as near as they still are two. */
export const TIGHT = 16;
const HALF = TARGET / 2;
/** From its price to the middle of a triangle. */
const BESIDE = 7;

/** One sign in the plot. */
export interface Sign {
  /** Its middle, far enough from the edges for a finger. */
  readonly x: number;
  readonly y: number;
  /** Where its bar is. */
  readonly barX: number;
  /** It points at its price. The others stand in the row. */
  readonly isAtPrice: boolean;
  /** The only trade of a bar, and its price is not in the plot or has no room there. */
  readonly hasNoRoom: boolean;
  readonly counts: Counts;
  readonly first: Placed;
  readonly parts: readonly (readonly Placed[])[];
}

interface Part {
  readonly index: number;
  readonly placed: readonly Placed[];
  readonly counts: Counts;
  readonly hasNoRoom?: boolean;
}

/**
 * Takes the most common steps of a frame: at most two signs for each `spacing`, and nothing that is as many as the events.
 * `spacing`: of the trades at their prices. The row has room for its counts always.
 */
export function signsOf(
  { slots }: EventIndex,
  {
    from,
    to,
    x,
    y,
    width,
    height,
    legendHeight,
  }: Pick<Frame, 'from' | 'to' | 'x' | 'y' | 'width' | 'height' | 'legendHeight'>,
  spacing = TARGET,
): readonly Sign[] {
  // Not one of them would fit. The list still has all of them.
  if (width < TARGET || height - legendHeight < TARGET) {
    return [];
  }
  const centerOf = (index: number, half = HALF) => Math.min(width - half, Math.max(half, x(index)));
  /** From the first one of each group, so that a chain of near ones does not become one group. */
  const grouped = <T extends { readonly index: number }>(all: readonly T[], size = TARGET) => {
    const groups: T[][] = [];
    for (const each of all) {
      const group = groups.at(-1);
      if (group && centerOf(each.index, size / 2) - centerOf(group[0]!.index, size / 2) < size) {
        group.push(each);
      } else {
        groups.push([each]);
      }
    }
    return groups;
  };
  const signs: Sign[] = [];
  const row: Part[] = [];
  const visible = slots.slice(
    countFirst(slots.length, (i) => slots[i]!.index < from),
    countFirst(slots.length, (i) => slots[i]!.index <= to),
  );

  for (const group of grouped(
    visible.filter(({ priced }) => priced.length),
    spacing,
  )) {
    const [{ index, price, priced, counts }] = group as [Slot];
    const isAlone = group.length === 1 && price !== null;
    const at = isAlone ? y(price) + (counts.priced.buys ? BESIDE : -BESIDE) : NaN;
    const barX = x(index);
    if (at - spacing / 2 >= legendHeight && at + spacing / 2 <= height - TARGET && barX >= 0 && barX <= width) {
      signs.push({
        x: centerOf(index, spacing / 2),
        y: at,
        barX,
        isAtPrice: true,
        hasNoRoom: false,
        counts: counts.priced,
        first: priced[0]!,
        parts: [priced],
      });
    } else {
      row.push(
        ...group.map((each) => ({
          index: each.index,
          placed: each.priced,
          counts: each.counts.priced,
          hasNoRoom: isAlone,
        })),
      );
    }
  }
  for (const { index, row: placed, counts } of visible) {
    if (placed.length) {
      row.push({ index, placed, counts: counts.row });
    }
  }
  for (const group of grouped(row.sort((a, b) => a.index - b.index))) {
    const [{ index, placed, hasNoRoom = false }] = group as [Part];
    const counts = group.map((each) => each.counts).reduce(add);
    signs.push({
      x: centerOf(index),
      y: height - HALF,
      barX: x(index),
      isAtPrice: false,
      hasNoRoom: hasNoRoom && counts.total === 1,
      counts,
      first: placed[0]!,
      parts: group.map((each) => each.placed),
    });
  }
  return signs;
}

/** What a sign stands for, in the order of a list. Only for a list: it can be thousands. */
export const membersOf = ({ parts }: Pick<Sign, 'parts'>, { all }: EventIndex): readonly Placed[] => {
  // By the event: with a new bar all places are new objects.
  const members = new Set(parts.flat().map(({ event }) => event));
  return all.filter(({ event }) => members.has(event));
};
