// `undefined` puts an option back to its default, also for a page with `exactOptionalPropertyTypes`.
// Only the types: the rest of the source is not written for that flag.
import type { LegendRow } from '../../../src/module-types.ts';
import type { ChartOptions, Theme } from '../../../src/types.ts';

type Takes<T> = { [K in keyof T]-?: undefined } extends T ? true : false;
type Groups =
  | 'candles'
  | 'grid'
  | 'crosshair'
  | 'lastPrice'
  | 'legend'
  | 'priceAxis'
  | 'timeAxis'
  | 'view'
  | 'input'
  | 'panes';

export const options: Takes<Omit<ChartOptions, 'symbol' | 'interval' | 'datafeed'>> = true;
export const groups: { [G in Groups]: Takes<Exclude<ChartOptions[G], false | undefined>> } = {
  candles: true,
  grid: true,
  crosshair: true,
  lastPrice: true,
  legend: true,
  priceAxis: true,
  timeAxis: true,
  view: true,
  input: true,
  panes: true,
};
export const controls: Takes<NonNullable<Theme['controls']>> = true;
export const row: Takes<Omit<LegendRow, 'label' | 'values'>> = true;

// @ts-expect-error: without the flag this would be true.
export const strict: Takes<{ lines?: boolean }> = true;
