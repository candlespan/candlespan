// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import {
  area,
  baseline,
  bars,
  candles,
  chartType,
  defineChartType,
  heikinAshi,
  hollowCandles,
  line,
  type ChartTypeApi,
  type ChartTypeDefinition,
  type ChartTypeOptions,
  type TypeChoice,
  type TypeSettings,
} from '../../src/chart-types.ts';
import { createChart, type Datafeed } from '../../src/index.ts';

declare const box: HTMLElement;
declare const datafeed: Datafeed;
const options = { symbol: 'AAPL', interval: '1D', datafeed } as const;

// --- `use` and `onChange` follow from `available`
const few = chartType({
  available: [candles, line],
  initial: 'line',
  onChange: ({ id }) => id satisfies 'candles' | 'line',
});
const chart = createChart(box, { ...options, modules: [few] });
const api = chart.modules.chartType!;
api.use('line');
api.use(api.now);
api.now.id satisfies 'candles' | 'line';
// @ts-expect-error it may have failed or left the list
chart.modules.chartType.use('line');
// @ts-expect-error not in `available`
api.use('renko');
// @ts-expect-error not in `available`
api.use({ id: 'bars' });
// Whether a type takes one is known when it runs.
api.use('line', { level: 5 });
// @ts-expect-error a number
api.use('line', { level: '5' });
// @ts-expect-error read only
api.now = { id: 'line' };

// --- all of ours
const every = chartType({
  available: [candles, bars, line, area, hollowCandles, heikinAshi, baseline],
  initial: 'heikin-ashi',
});
const { modules } = createChart(box, { ...options, modules: [every] });
modules.chartType?.use('area');
modules.chartType?.use('hollow-candles');
modules.chartType?.use('baseline', { level: 101.5 });
modules.chartType?.now.level?.price satisfies number | undefined;
// @ts-expect-error the id, and not the name of the export
modules.chartType?.use('heikinAshi');

// --- the options
// @ts-expect-error a type that is not available
chartType({ available: [candles, line], initial: 'area' });
// @ts-expect-error these are definitions, and no ids
chartType({ available: ['line'] });
// @ts-expect-error it has nothing to choose from
chartType({});
// @ts-expect-error no such option
chartType({ available: [candles], menus: false });
// @ts-expect-error the chart does not wait for it
chartType({ available: [candles], initial: async () => ({ id: 'candles' }) });
api.update({ available: [line, candles], controls: false, color: undefined, lineWidth: 3, onChange: undefined });
// @ts-expect-error a type that `use` knows nothing of
api.update({ available: [bars] });
// @ts-expect-error it only counts at the start
api.update({ initial: 'line' });

// --- saved as JSON and given back
const saved: TypeChoice = JSON.parse('{}');
chartType({ available: [candles, line], initial: saved });
// @ts-expect-error undefined is the default, and null is none
chartType({ available: [candles, line], initial: null });
// @ts-expect-error what a trader has picked is kept by the chart, so nobody has to ask again
chartType({ available: [candles, line], initial: () => null });
export const typed: ChartTypeOptions = {
  available: [candles],
  initial: saved,
  onChange: (choice: TypeChoice) => void choice,
};

// --- a list built at run time takes any id
export function builtAtRunTime(isPro: boolean) {
  const available: ChartTypeDefinition[] = isPro ? [candles, bars, line] : [candles, line];
  const { modules } = createChart(box, { ...options, modules: [chartType({ available, controls: false })] });
  return available.map(({ id, name }) => ({ name, onClick: () => modules.chartType?.use(id) }));
}

// --- a type of the page
const dots = defineChartType({
  id: 'acme/dots',
  name: 'Dots',
  layer: ({ color, lineWidth }: TypeSettings) => ({
    draw(painter, { bars, from, to, x, y, theme }) {
      for (let i = from; i <= to; i++) {
        painter.rect(x(i), y(bars[i]!.close), lineWidth, lineWidth, color ?? theme.text);
      }
    },
  }),
});
dots.id satisfies 'acme/dots';
chartType({ available: [candles, dots], initial: 'acme/dots' });
// @ts-expect-error the layer is missing
defineChartType({ id: 'acme/none', name: 'None' });
// @ts-expect-error it is frozen
dots.name = 'Points';

// Each kind of chart fits into a helper that takes any of them.
export const shown = (each: Pick<ChartTypeApi, 'now'>) => each.now.id;
shown(api);
