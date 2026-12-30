// Only `@candlespan/angular` and what makes the options: every type has to have a name that an app can import.
import { computed, Directive, viewChild } from '@angular/core';
import { CandlespanChart, chartContent, chartState } from '../../../src/angular.ts';
import type { Datafeed } from '../../../src/index.ts';
import { volume } from '../../../src/volume.ts';

export const optionsFor = (datafeed: Datafeed) =>
  computed(() => ({ symbol: 'AAPL', interval: '1D' as const, datafeed, modules: [volume()] }));
export const contentOf = chartContent;
export const stateOf = chartState;
export class MyChart extends CandlespanChart {}
@Directive()
export class WithChart {
  readonly box = viewChild(CandlespanChart);
}
