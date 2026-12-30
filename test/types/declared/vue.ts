// Only `@candlespan/vue` and what makes the options: every type of the result has to have a name that an app can import.
import { shallowRef } from 'vue';
import type { Datafeed } from '../../../src/index.ts';
import { useChart, useChartContent, useChartState } from '../../../src/vue.ts';
import { volume } from '../../../src/volume.ts';

const host = shallowRef<HTMLElement | null>(null);
const modules = [volume()];

export const usePrices = (datafeed: Datafeed) =>
  useChart(host, () => ({ symbol: 'AAPL', interval: '1D', datafeed, modules }));
export const usePanel = () => useChartContent({});
export const stateOf = useChartState;
