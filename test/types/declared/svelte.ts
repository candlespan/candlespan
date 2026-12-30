// Only `@candlespan/svelte` and what makes the options: every type of the result has to have a name that an app can import.
import type { Datafeed } from '../../../src/index.ts';
import { chartAttachment, chartContent, chartState } from '../../../src/svelte.ts';
import { volume } from '../../../src/volume.ts';

const modules = [volume()];

export const prices = (datafeed: Datafeed) =>
  chartAttachment(() => ({ symbol: 'AAPL', interval: '1D', datafeed, modules }));
export const contentOf = chartContent;
export const stateOf = chartState;
