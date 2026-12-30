import type { LoaderState } from '../data/loader.ts';
import type { ChartType, Logarithm, RelativeLabels } from '../module-types.ts';
import { translate } from '../text.ts';
import type { ChartOptions, ChartState, Language, PriceLabels, SymbolInfo, Theme } from '../types.ts';

/** What the chart speaks without a language. */
export const ENGLISH: Language = Object.freeze({});

/** What of the state a picture shows. */
export type Shown = Pick<ChartState, 'chartType' | 'scale' | 'priceLabels'>;

/** `scale` is what was chosen, or what is drawn. */
export const shownWith = (
  type?: ChartType | null,
  {
    logarithm,
    labels = 'price',
  }: {
    readonly logarithm?: Logarithm | null | undefined;
    readonly labels?: PriceLabels | RelativeLabels | undefined;
  } = {},
): Shown => ({
  chartType: type?.id ?? 'candles',
  scale: logarithm ? 'logarithmic' : 'linear',
  priceLabels: typeof labels === 'string' ? labels : labels.name,
});

/** What a chart reports to the page around it and to its modules, which cannot change it. `info` is the loaded symbol. */
export function chartState(
  { symbol, interval, timezone }: Pick<ChartOptions, 'symbol' | 'interval' | 'timezone'>,
  state: LoaderState,
  info: SymbolInfo | null,
  theme: Theme,
  language: Language,
  shown: Shown,
  barWidth: number,
): ChartState {
  // The first bars arrive before the status changes: both are reported together.
  const known = state.kind === 'loading' ? null : info;
  return Object.freeze({
    symbol,
    info: known,
    interval,
    timezone: timezone ?? known?.timezone ?? null,
    status: state.kind,
    message: state.kind === 'failed' ? translate(language, state.message) : null,
    live: state.kind === 'ready' && state.live,
    theme,
    language,
    ...shown,
    barWidth,
  });
}
