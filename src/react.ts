'use client';

export { CandlespanChart, type CandlespanChartProps } from './react/candlespan-chart.ts';
export { useChartContent, useChartState } from './react/chart-content.ts';
export type { Content, CustomChart } from './controls/content.ts';
// The type of the component names them, so a package that wraps it and emits declarations needs them here too.
export type { AnyModule, ModuleEntry } from './index.ts';
