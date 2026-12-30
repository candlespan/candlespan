import type { ChartOptions } from '../index.ts';

/** What a page can change while a chart runs. The other two count only when it is made, and `update` throws for them. */
export type LiveOptions = Omit<ChartOptions, 'saved' | 'barWidth'>;

const same = (a: unknown, b: unknown) =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => item === b[i]));

/**
 * A copy of the options and of each list in them. Where a framework notes what is read, the page can change one of them in
 * place. Nothing deeper is read: a datafeed and a module are none of its business.
 */
export const readOptions = (options: ChartOptions): ChartOptions =>
  Object.fromEntries(
    Object.entries(options).map(([name, value]) => [name, Array.isArray(value) ? [...value] : value]),
  ) as unknown as ChartOptions;

/**
 * What is different in `next`, for `chart.update`. An option that is missing there is undefined, which is its default.
 * `last` has to be what the page gave, not what the chart has: a module may have changed that, and it stays.
 */
export function changesBetween(last: ChartOptions, next: ChartOptions): Partial<LiveOptions> {
  const { saved: _, barWidth: __, ...all } = { ...last, ...next };
  const keys = Object.keys(all) as (keyof LiveOptions)[];
  return Object.fromEntries(keys.filter((key) => !same(last[key], next[key])).map((key) => [key, next[key]]));
}
