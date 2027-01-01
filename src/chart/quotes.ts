import { LEFT, PADDING } from '../controls/legend-view.ts';
import { delayedText } from '../data/delayed.ts';
import type { LoaderState } from '../data/loader.ts';
import { translate } from '../text.ts';
import type { Bar, Language, SymbolInfo } from '../types.ts';
import type { Named } from './accessible-name.ts';
import { barTime, quoteText, type Quote, type QuoteText } from './legend.ts';
import { priceFormat } from './price-format.ts';
import { barReadout, type BarReadout } from './readout.ts';
import type { Settings } from './settings.ts';

/** Every text with a price, for the legend and for the accessible name. */
export interface Quotes {
  readonly legend: QuoteText;
  readonly name: Named;
  readonly quote: Quote;
  readonly read: BarReadout | null; // if somebody wants it, and there is a bar
}

export interface Quoted {
  readonly bars: readonly Bar[];
  readonly symbol: SymbolInfo | null;
  readonly options: Settings;
  readonly state: LoaderState;
  readonly language: Language;
  now(): number;
  readonly isRead: boolean;
  readonly overlay: Pick<CanvasRenderingContext2D, 'font' | 'measureText'>;
  /** How wide the plot is. */
  readonly plot: number;
}

export const isLive = (state: LoaderState) => state.kind === 'ready' && state.live;

/** `index`: the bar under the crosshair, null for the last one. Runs the format of the page, so a frame calls it before it writes anything. */
export function quotesOf(
  { bars, symbol, options, state, language, now, isRead, overlay, plot }: Quoted,
  index: number | null,
): Quotes {
  const { locale } = language;
  const about = { name: symbol?.name ?? options.symbol, interval: options.interval };
  const format = priceFormat(options, symbol?.tickSize ?? 1, locale);
  const last = bars.at(-1);
  const price = last && { text: format(last.close), time: now() };
  const live = isLive(state);
  const stale = state.kind === 'ready' && !live ? translate(language, 'Not live') : '';
  const bar = bars.at(index ?? -1);
  const timezone = options.timezone ?? symbol?.timezone ?? 'UTC';
  const time = barTime(bar?.time ?? 0, options, timezone, locale);
  // Between the paddings of the legend. Every digit counts as 0, so that a price that ticks does not turn the words into letters and back.
  const { font } = overlay;
  const fits = (text: string) => {
    // The prices are bold.
    overlay.font = `600 ${font}`;
    const { width } = overlay.measureText(text.replace(/\d/g, '0'));
    overlay.font = font;
    return width <= plot - 2 * LEFT - PADDING;
  };
  const quote = { ...about, format, bar, selected: bar !== last, language, time, fits };
  return {
    legend: quoteText(quote, options.legend),
    name: { ...about, timezone, language, stale, delayed: delayedText(symbol, language), price },
    quote,
    read: bar && last && isRead ? barReadout(quote, { symbol: options.symbol, bar, last, live }) : null,
  };
}

/** The texts of the last frame. A chart that is moved has the same ones, and they were a tenth of the time of its frame. */
export class KeptQuotes {
  private reason: readonly unknown[] = [];
  private quotes: Quotes | null = null;

  /** `digits` is their width, which tells another font from the one before. */
  of(given: Quoted, index: number | null, digits: number): Quotes {
    const { bars, symbol, options, state, language, now, isRead, overlay, plot } = given;
    const { priceAxis, timeAxis } = options;
    // Only the page knows when its format says something else, so that is asked in every frame.
    if (isRead || (priceAxis && priceAxis.format) || (timeAxis && timeAxis.format)) {
      return quotesOf(given, index);
    }
    const reason = [bars.at(index ?? -1), bars.at(-1), symbol, options, state, language, plot, overlay.font, digits];
    if (!this.quotes || reason.some((value, i) => value !== this.reason[i])) {
      this.quotes = quotesOf(given, index);
      this.reason = reason;
    }
    const { name } = this.quotes;
    return { ...this.quotes, name: { ...name, price: name.price && { ...name.price, time: now() } } };
  }
}
