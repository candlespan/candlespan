import { element, focusedIn, PLAIN_TEXT, setText } from '../controls/element.ts';
import type { LegendLook } from '../controls/legend-view.ts';
import type { LoaderState } from '../data/loader.ts';
import { cssColor } from '../render/rgba.ts';
import type { Palette } from '../render/theme.ts';
import { formatTime, pageTime, zoneName } from '../scale/time-labels.ts';
import { translate, whole } from '../text.ts';
import type { Bar, Direction, Interval, Language, Theme } from '../types.ts';
import { legendInset, type ChartConfig } from './config.ts';

export interface StateElements {
  root: HTMLElement;
  stale: HTMLElement;
  message: HTMLElement;
  messageText: HTMLElement;
  retry: HTMLElement;
}

export interface Quote {
  name: string;
  interval: Interval;
  bar: Bar | undefined;
  selected: boolean; // the bar under the crosshair, and not the last one
  language: Language;
  format(price: number): string;
  /** Of the bar. */
  time(length: 'full' | 'short'): string;
  /** Whether a text has room in one line of the plot. */
  fits(text: string): boolean;
}

/** What the legend says about a bar. `prices` has a line of its own if both do not fit into one. */
export interface QuoteText {
  about: string;
  direction: Direction | null; // of the bar, its close against its open
  prices: string;
  /** As they stand in `prices`, one after the other. */
  values?: readonly string[];
  /** Name and interval, as in `about`. */
  symbol?: string;
  /** The word in `about` that says that it is not the last bar. */
  selected?: string;
}

/** Of a bar, its close against its open. */
export const directionOf = ({ open, close }: Bar): Direction => (close > open ? 'up' : close < open ? 'down' : 'flat');

const SIGNS: Record<Direction, string> = { up: '\u25b2', down: '\u25bc', flat: '\u2013' };

const signOf = (direction: Direction | null) => (direction ? ` ${SIGNS[direction]}` : '');

/** Letters that are written from right to left, and characters that set a direction. */
const TURNS =
  /[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

/** What the legend says about a bar, without the parts that are off. */
export function quoteText(quote: Quote, legend: ChartConfig['legend']): QuoteText {
  const { name, interval, bar, selected, language, format, time, fits } = quote;
  if (!legend) {
    return { about: '', direction: null, prices: '' };
  }
  // In one line, or the prices would move down, and on its own, or it would turn them and the interval around.
  const plain = name.replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\p{Cc}\u2028\u2029]/gu, ' ');
  const shown = TURNS.test(name) ? `\u2068${plain}\u2069` : plain;
  const symbol = legend.symbol ? [shown, translate(language, interval)] : [];
  const known = symbol.length ? { symbol: symbol.join(' · ') } : {};
  if (!bar) {
    return { about: symbol.join(' · '), direction: null, prices: '', ...known };
  }
  const direction = legend.time ? directionOf(bar) : null;
  const which = selected ? translate(language, 'Selected') : translate(language, 'Latest');
  const abouts = legend.time
    ? [[which, time('full')], [which, time('short')], []].map((when) => [...symbol, ...when].join(' · '))
    : [];
  // Without the time if need be, which the axis has too.
  const about = abouts.find((text) => fits(text + signOf(direction))) ?? symbol.join(' · ');
  const values = [bar.open, bar.high, bar.low, bar.close].map((price) => whole(format(price)));
  return {
    about,
    direction,
    prices: legend.prices ? pricesOf(bar, quote) : '',
    values,
    ...known,
    ...(selected && { selected: which }),
  };
}

/** So that a line never ends between a price and its name. */
const inOne = (texts: string[]) => texts.map(whole).join('  ');

export const priceWords = (
  { open, high, low, close }: Bar,
  { language, format }: Pick<Quote, 'language' | 'format'>,
): string =>
  inOne([
    translate(language, 'Open {price}', { price: format(open) }),
    translate(language, 'High {price}', { price: format(high) }),
    translate(language, 'Low {price}', { price: format(low) }),
    translate(language, 'Close {price}', { price: format(close) }),
  ]);

/** In words if they have room, and otherwise with their first letters. */
function pricesOf(bar: Bar, quote: Quote): string {
  const { format, fits } = quote;
  const words = priceWords(bar, quote);
  const { open, high, low, close } = bar;
  return fits(words)
    ? words
    : inOne([`O ${format(open)}`, `H ${format(high)}`, `L ${format(low)}`, `C ${format(close)}`]);
}

/** The time of a bar as the crosshair writes it, with its zone if that is not up to the page. */
export function barTime(
  at: number,
  { interval, timeAxis }: Pick<ChartConfig, 'timeAxis'> & { interval: Interval },
  timezone: string,
  locale: string | undefined,
): Quote['time'] {
  return (length) =>
    pageTime(timeAxis, at, () => {
      const text = formatTime(at, interval, timezone, locale, length === 'full' ? 'needed' : length);
      return length === 'full' ? `${text} ${zoneName(at, interval, timezone, locale)}`.trimEnd() : text;
    });
}

export function legendLook(
  config: Pick<ChartConfig, 'legend' | 'priceAxis'>,
  palette: Palette,
  { width, height, axisWidth }: { width: number; height: number; axisWidth: number },
): LegendLook {
  const opacity = config.legend ? config.legend.background : 0;
  // Before the first frame nobody knows how wide the axis will be.
  const plot = axisWidth === Infinity ? width : width - axisWidth;
  return {
    width,
    height,
    axisWidth: legendInset(config, axisWidth),
    plot,
    hasAbout: config.legend && (config.legend.symbol || config.legend.time),
    background: opacity ? cssColor(palette.background, opacity) : '',
    paneBackground: cssColor(palette.background, opacity || 0.8),
    surface: cssColor(palette.background, 1),
  };
}

/** Writes a text with some of its words, in their order, in a color of their own. */
function writeWith(part: HTMLElement, text: string, words: readonly (readonly [word: string, color: string])[]): void {
  if (part.textContent === text) {
    return;
  }
  part.replaceChildren();
  let rest = text;
  for (const [value, color] of words) {
    const at = rest.indexOf(value);
    // A language can write them in another way.
    if (at < 0) {
      break;
    }
    part.append(rest.slice(0, at));
    element(part, 'span', { ...PLAIN_TEXT, fontWeight: '600', color: `var(--candlespan-${color})` }).textContent =
      value;
    rest = rest.slice(at + value.length);
  }
  part.append(rest);
}

export function showQuote(
  legend: HTMLElement,
  { about, direction, prices, values = [], symbol, selected }: QuoteText,
  theme: Pick<Theme, 'up' | 'down'>,
): void {
  if (!legend.firstElementChild) {
    legend.style.color = 'var(--candlespan-muted-foreground)';
    element(legend, 'span', PLAIN_TEXT);
    element(legend, 'span', PLAIN_TEXT, { 'aria-hidden': 'true' });
    // Below the others as a whole if it has no room next to them.
    element(legend, 'span', { ...PLAIN_TEXT, display: 'inline-block', maxWidth: '100%' }, { 'data-part': 'prices' });
  }
  const [aboutPart, sign, pricesPart] = legend.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
  writeWith(aboutPart, about, [
    ...(symbol ? [[symbol, 'text'] as const] : []),
    ...(selected ? [[selected, 'ring'] as const] : []),
  ]);
  setText(sign, signOf(direction) + (about && prices ? '  ' : ''));
  sign.style.color = direction && direction !== 'flat' ? theme[direction] : '';
  writeWith(
    pricesPart,
    prices,
    values.map((value) => [value, 'text']),
  );
  // Without a text the gap next to it would still be seen.
  legend.style.display = about || prices ? '' : 'none';
}

function showMessage({ root, message, messageText, retry }: StateElements, text: string, canRetry: boolean): void {
  const loses = !canRetry && focusedIn(retry) === retry;
  setText(messageText, text);
  retry.style.display = canRetry ? 'flex' : 'none';
  // From now on, also without a text: a live region that appears together with its text is not announced.
  message.style.display = 'flex';
  // It lies over the whole picture, and a page may give every div a background.
  message.style.clipPath = text ? '' : 'inset(50%)';
  // Last: it runs code of the page, which may change the message.
  if (loses) {
    root.focus({ preventScroll: true });
  }
}

/**
 * `drawFailure` is why the last frame could not be drawn. The reason of a failed load goes first: without bars there is
 * nothing to draw, and its Retry button is the way on.
 */
export function showState(
  elements: StateElements,
  { state, language }: { state: LoaderState; language: Language },
  drawFailure: string | null,
): void {
  const stale = state.kind === 'ready' && !state.live;
  setText(elements.stale, stale ? translate(language, 'Not live') : '');
  // Out of the line while it is empty, or the gap next to it would still be seen.
  elements.stale.style.position = stale ? '' : 'absolute';
  const text =
    state.kind === 'failed'
      ? translate(language, state.message)
      : drawFailure !== null
        ? translate(language, 'Cannot draw the chart: {reason}', { reason: translate(language, drawFailure) })
        : state.kind === 'loading'
          ? translate(language, 'Loading')
          : state.kind === 'empty'
            ? translate(language, 'No data')
            : '';
  showMessage(elements, text, state.kind === 'failed');
}
