import { isObject } from '../tell-page.ts';

/** The fewest bars that a script is measured with. Over 1000 a thing that happens rarely is missed too often. */
export const LEAST = 5000;

/** The first bar that a script gets: at most `most` of the newest ones, and at least 98 % of that. It moves on in steps, for with another one it is measured anew. */
export function firstOf(count: number, most: number): number {
  const step = Math.floor(most / 50);
  return count <= most ? 0 : Math.ceil((count - most) / step) * step;
}

/** The lists for all `count` bars, from those for the bars from `first` on. What is no such list stays as it is, for the chart to refuse. */
export function inPlace(values: unknown, first: number, count: number): unknown {
  const placed = (list: unknown): unknown => {
    if (list instanceof Float64Array && list.length === count - first) {
      const all = new Float64Array(count).fill(NaN);
      all.set(list, first);
      return all;
    }
    return Array.isArray(list) && list.length === count - first
      ? [...Array<null>(first).fill(null), ...(list as unknown[])]
      : list;
  };
  const both = (list: unknown): unknown => {
    if (!isObject(list) || !('colors' in list)) {
      return placed(list);
    }
    const { values, colors } = list as { readonly values?: unknown; readonly colors: unknown };
    return { values: placed(values), colors: placed(colors) };
  };
  return Object.fromEntries(Object.entries(Object(values) as object).map(([name, list]) => [name, both(list)]));
}

const MOST = 8;

/** What was measured, for the last pairs of a series and inputs. */
export class Measured {
  /** The one that was used last stands at the end. */
  private readonly all = new Map<string, { readonly bars: number; readonly warmup: number }>();

  /** undefined: never, or there are twice as many bars by now. */
  get(key: string, bars: number): number | undefined {
    const found = this.all.get(key);
    return found && bars < 2 * found.bars ? found.warmup : undefined;
  }

  set(key: string, bars: number, warmup: number): void {
    // How long ago it was measured, and not how long ago it was asked for.
    const before = this.all.get(key);
    const isKnown = before !== undefined && before.warmup === warmup && bars < 2 * before.bars;
    this.all.delete(key);
    this.all.set(key, isKnown ? before : { bars, warmup });
    if (this.all.size > MOST) {
      this.all.delete(this.all.keys().next().value!);
    }
  }
}
