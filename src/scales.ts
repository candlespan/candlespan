import type { RelativeLabels } from './module-types.ts';
import { index100 as indexRules } from './scale/index-100.ts';
import { percent as percentRules } from './scale/percent.ts';

export type { ChartModule } from './module-types.ts';
export { priceScale, type PriceScaleApi, type PriceScaleSettings } from './scales/attach.ts';
export type { PriceScaleLiveOptions, PriceScaleOptions, ScaleChoice } from './scales/options.ts';
export type { ScaleName } from './types.ts';

/** The price axis in percent, for `labels` of `setScale`. */
export const percent: RelativeLabels = percentRules;

/** As `percent`, with 100 where 0 % is. */
export const index100: RelativeLabels = indexRules;
