import {
  ema,
  indicators,
  rsi,
  sma,
  type Available,
  type IndicatorsApi,
  type IndicatorsOptions,
} from '../../src/indicators.ts';
import type { IndicatorSets, SetsApi } from '../../src/indicators/sets.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { IndicatorChart } from './indicator-chart.ts';
import { keepIn } from './keeping-chart.ts';

/** A chart with an SMA of the page and these sets, which keeps what a trader sets. `before` and `after`: other modules. */
export function chartWithSets(
  sets: IndicatorSets,
  options: Partial<IndicatorsOptions> = {},
  {
    before = [],
    after = [],
    saved,
  }: { before?: readonly AnyModule[]; after?: readonly AnyModule[]; saved?: object } = {},
) {
  const chart = new IndicatorChart();
  const { host } = chart.fake;
  if (saved) {
    host.kept.replace(JSON.parse(JSON.stringify(saved)))();
  }
  keepIn(chart.fake);
  const module = indicators<Available>({
    available: [sma, ema, rsi],
    initial: [{ id: 'sma' }],
    controls: false,
    ...options,
    sets,
  });
  const all = [...before, module, ...after];
  host.set(all);
  const api = host.apis.indicators as IndicatorsApi & { sets: SetsApi };
  return { chart, host, api, sets: api?.sets, module, all, ids: () => api.active.map(({ id }) => id).join() };
}
