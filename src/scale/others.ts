import type { Counted, Visible } from './scale-in-use.ts';

type Factors = Counted['factors'];

/** What other symbols in the main pane do to its scale. */
export interface Others {
  /** The bar at which the percentages begin, `picked` if that of a day, and who counts there when the main symbol costs `close`. */
  begin(visible: Visible, picked: number | null): { readonly at: number; factors(close: number): Factors };
  /** The first one with a price in view that stands below `lowest` on the axis, null without one. */
  nearZero(visible: Visible, lowest: number, factors: Factors): string | null;
}

/** Another symbol in the main pane. */
export interface Other {
  readonly key: object; // the same one as long as it is there
  readonly name: string;
  /** Its real price at a bar of the chart, null where it has none. */
  price(index: number): number | null;
  /** What is before its first price is known: its bars reach the first visible bar, or there are no older ones. */
  readonly reaches: boolean;
}

/**
 * The first visible bar at which the main symbol and all others that count have a price. One whose older bars are still
 * missing does not count, or every number would jump with each page of it.
 */
function firstCommon({ from, to }: Visible, others: readonly Other[]) {
  let at = from;
  const counting: Other[] = [];
  for (const other of others) {
    if (!other.reaches && other.price(from) === null) {
      continue;
    }
    const all = [...counting, other];
    let first = at;
    while (first <= to && all.some((each) => each.price(first) === null)) {
      first++;
    }
    if (first > to) {
      continue;
    }
    at = first;
    counting.push(other);
  }
  return { at, counting };
}

/** The rules for other symbols on the scale of the main one, null without any. They come in the order in which they were added. */
export function scaleOfOthers(others: readonly Other[]): Others | null {
  if (!others.length) {
    return null;
  }
  const isSeen =
    ({ from, to }: Visible) =>
    (other: Other) => {
      for (let i = from; i <= to; i++) {
        if (other.price(i) !== null) {
          return true;
        }
      }
      return false;
    };
  return {
    begin(visible, picked) {
      const { at, counting } =
        picked === null ? firstCommon(visible, others) : { at: picked, counting: others.filter(isSeen(visible)) };
      return {
        at,
        factors(close) {
          const factors = new Map<object, number>();
          for (const other of counting) {
            const price = other.price(at);
            if (price !== null && price > 0) {
              factors.set(other.key, close / price);
            }
          }
          return factors;
        },
      };
    },
    nearZero({ from, to }, lowest, factors) {
      const isLow = (other: Other) => {
        const factor = factors.get(other.key);
        if (factor === undefined) {
          return false;
        }
        for (let i = from; i <= to; i++) {
          if ((other.price(i) ?? Infinity) * factor < lowest) {
            return true;
          }
        }
        return false;
      };
      return others.find(isLow)?.name ?? null;
    },
  };
}
