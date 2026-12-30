import { builtIntervals, type BuiltFrom } from '../../src/built-intervals.ts';
import type { ChartError, Datafeed } from '../../src/index.ts';
import { indicatorSets } from '../../src/indicators/sets.ts';
import { layoutStore, type LayoutsHere } from '../../src/layouts.ts';
import { scripts } from '../../src/scripts.ts';

declare const datafeed: Datafeed;
declare const here: LayoutsHere;

export const built: Datafeed = builtIntervals(datafeed, { '5m': '1m', '1W': '1D' });
const table: BuiltFrom = { '1M': '1D' };
export const again = builtIntervals(datafeed, table);
// @ts-expect-error no interval
builtIntervals(datafeed, { weekly: '1D' });
// @ts-expect-error built from no interval
builtIntervals(datafeed, { '1W': 'day' });

/** One for the chart and for the stores of the page. */
const onError = ({ code, module, message }: ChartError) => console.error(code, module, message);
layoutStore({ here, onError });
indicatorSets({ user: 'ann', onError });
export const mine = scripts({ sandbox: '/sandbox.html', storage: { load: async () => [] }, onError });
