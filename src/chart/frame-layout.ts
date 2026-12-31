import { highestOf } from '../bar-snapshot.ts';
import { GUESS, PADDING } from '../render/overlay.ts';
import type { PriceRange } from '../scale/price-axis.ts';
import type { ScaleInUse } from '../scale/scale-in-use.ts';
import { TICK_SPACING, timeTicks, type Times, type TimeTick } from '../scale/time-labels.ts';
import { visibleRange, xOfIndex, type View } from '../scale/view.ts';
import type { Bar, Interval } from '../types.ts';
import type { ChartConfig } from './config.ts';
import { KeptTicks } from './kept-ticks.ts';
import type { Box } from './legend-fade.ts';
import { futureOf, layersOf, layoutPanes, type PaneLayout, type PanesInput } from './panes.ts';

const TIME_AXIS_HEIGHT = 28;
/** Between two time labels that are wider than ours. */
const LABEL_GAP = 16;

type Measure = (text: string) => number;

export interface LayoutInput extends PanesInput {
  size: { width: number; height: number };
  /** The price axis is at least as wide. */
  axisWidth?: number;
  view: View;
  interval: Interval;
  timezone: string;
  config: Pick<ChartConfig, 'priceAxis' | 'timeAxis' | 'lastPrice' | 'panes'>;
}

/** What one frame shows: the size of all panes without the axes, the visible bars, the time ticks and each pane. */
export interface FrameLayout {
  view: View;
  width: number;
  height: number;
  visible: { from: number; to: number } | null;
  timeTicks: TimeTick[];
  /** The main one first. */
  panes: readonly PaneLayout[];
  /** The range of the main pane if it were not scaled by hand. */
  auto: PriceRange | null;
  /** Of the main pane. */
  scale: ScaleInUse;
}

/**
 * The distance between time labels of the page. It only grows until the format, the interval or the zoom is another one:
 * by the labels in view alone, all of them would move to other bars whenever a wide one comes or goes.
 */
export class LabelSpacing {
  private reason: readonly unknown[] = [];
  private widest = 0;

  atLeast(needed: number, ...reason: readonly unknown[]): number {
    if (reason.some((value, i) => value !== this.reason[i])) {
      this.widest = 0;
    }
    this.reason = reason;
    return (this.widest = Math.max(this.widest, needed));
  }
}

/** Labels of the page can be wider than ours. Then there are fewer of them. */
function timeLabels(
  input: LayoutInput,
  { from }: { from: number },
  width: number,
  measure: Measure,
  spacing: LabelSpacing,
  kept: KeptTicks,
): TimeTick[] {
  const { bars, view, interval, timezone, language, config } = input;
  const ahead = futureOf(input.panes);
  // As many places as can be in view. Not by where the view stands, or labels would jump while somebody scrolls.
  const places = ahead ? Math.ceil((width + TICK_SPACING) / view.barWidth) : 0;
  const times: Times = {
    length: bars.length + places,
    at: (index) => (index < bars.length ? bars[index] : { time: ahead!(index) }),
  };
  const last = visibleRange(view, width, bars.length, times.length - 1)!.to;
  const format = config.timeAxis && config.timeAxis.format;
  const between = (from: number, to: number, spacing?: number) =>
    timeTicks(times, from, to, view.barWidth, interval, timezone, language.locale, spacing);
  const written = (ticks: TimeTick[]): TimeTick[] =>
    ticks.map(({ index, label }) => ({
      index,
      label: (index < bars.length ? '' : GUESS) + (format ? String(format(times.at(index)!.time, 'tick')) : label),
    }));
  // What the times follow from. Not the list itself: with each price it is another one, and only its last bar has changed.
  const ofBars = [bars[0], bars.length, bars.at(-1)!.time, view.barWidth, interval, timezone, language.locale];
  const ofPlaces = places ? [places, times.at(bars.length)!.time, times.at(times.length - 1)!.time] : [];
  const usual = written(kept.between(from, last, times.length, between, ...ofBars, ...ofPlaces));
  if (!format) {
    return usual;
  }
  const widest = Math.max(...usual.map(({ label }) => measure(label))) + LABEL_GAP;
  const needed = spacing.atLeast(widest, format, interval, view.barWidth);
  return needed > TICK_SPACING ? written(between(from, last, Math.min(needed, width))) : usual;
}

export function layoutFrame(
  input: LayoutInput,
  measure: Measure,
  spacing = new LabelSpacing(),
  kept = new KeptTicks(),
): FrameLayout {
  const { size, bars, view } = input;
  const { priceAxis, timeAxis, lastPrice } = input.config;
  const height = Math.max(0, size.height - (timeAxis ? TIME_AXIS_HEIGHT : 0));
  const minWidth = priceAxis ? Math.max(priceAxis.minWidth, input.axisWidth ?? 0) : 0;
  const ownFormat = priceAxis && priceAxis.format !== undefined;
  // The labels of a module or of the page must not push the candles out.
  const plain = input.panes.length === 1 && !layersOf(input.panes[0]!).length && !ownFormat;
  const limit = plain ? Infinity : size.width / 2;

  const fit = (axisWidth: number) => {
    const width = Math.max(0, size.width - axisWidth);
    const visible = bars.length && width && height ? visibleRange(view, width, bars.length) : null;
    const { scale, auto, panes } = layoutPanes(input, height, visible);
    const labels = panes.flatMap(({ axis, ticks, format, relative }, i) => {
      if (!axis) {
        return [];
      }
      // Every price the main axis can show lies between the ends of the range, except the last price. The format of
      // a module or of the page can be widest anywhere. To that of the page the ends are no prices: nobody sees them,
      // and the axis would get wider and narrower with their decimals.
      const ends = [axis.range.min, axis.range.max];
      const last = !i && lastPrice && lastPrice.label ? [bars.at(-1)!.close] : [];
      // A tenth more than the highest price, so the plot does not move back and forth with a price around 100 or 1,000.
      // Not for the format of the page, which gets only real prices.
      const reserve = last.length && !ownFormat ? [highestOf(bars) * 1.1] : [];
      const prices = [...(i || !ownFormat ? ends : []), ...(i || ownFormat ? ticks : []), ...last, ...reserve].map(
        (value) => format(value),
      );
      return relative ? [...prices, ...ticks.map(relative.tick), ...[...ends, ...last].map(relative.tag)] : prices;
    });
    // Every digit counts as 0: in many fonts a 1 is narrower, and the plot would move with the digits of a price that ticks.
    const widest = Math.max(0, ...labels.map((text) => measure(text.replace(/\d/g, '0'))));
    // Steps of 8 px keep the axis from jittering.
    const needed = priceAxis ? Math.max(minWidth, Math.ceil(Math.min(widest + 18, limit) / 8) * 8) : 0;
    return { width, visible, scale, auto, panes, needed, fits: needed <= axisWidth };
  };
  let fitted = fit(minWidth);
  if (fitted.needed !== minWidth) {
    fitted = fit(fitted.needed);
  }
  const { width, visible, scale, auto, panes, fits } = fitted;
  // After a linear first round this one can be a logarithm, which goes much further up.
  if (priceAxis && !(plain && fits)) {
    // A number that loses digits is a wrong one.
    const room = size.width - width - PADDING;
    for (const pane of panes) {
      const { relative, format } = pane;
      pane.ticks = pane.ticks.filter((tick) => measure((relative?.tick ?? format)(tick)) <= room);
    }
  }

  return {
    view,
    width,
    height,
    visible,
    timeTicks: visible ? timeLabels(input, visible, width, measure, spacing, kept) : [],
    panes,
    auto,
    scale,
  };
}

/** Whether a bar is drawn there, with its high and low. */
export function hasCandle(
  { view, width, visible, panes }: FrameLayout,
  bars: readonly Bar[],
  { left, right, top, bottom }: Box,
): boolean {
  const { axis } = panes[0]!;
  if (!visible || !axis) {
    return false;
  }
  const half = view.barWidth / 2;
  for (let i = visible.from; i <= visible.to; i++) {
    const x = xOfIndex(view, width, bars.length, i);
    if (x + half > left && x - half < right && axis.y(bars[i]!.high) < bottom && axis.y(bars[i]!.low) > top) {
      return true;
    }
  }
  return false;
}
