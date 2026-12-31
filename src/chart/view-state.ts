import { placed, type PriceRange } from '../scale/price-axis.ts';
import {
  afterAppend,
  clampView,
  keepPlace,
  limitBarWidth,
  pan,
  visibleRange,
  zoomAt,
  type View,
} from '../scale/view.ts';
import type { Bar } from '../types.ts';
import type { ChartConfig } from './config.ts';
import type { FrameLayout } from './frame-layout.ts';
import type { HeldScale } from './panes.ts';

/** What a chart starts with: `barWidth` if it is a number, else that of `view`, inside of the limits. */
const startingBarWidth = (barWidth: unknown, view: ChartConfig['view']): number =>
  limitBarWidth(typeof barWidth === 'number' && !Number.isNaN(barWidth) ? barWidth : view.barWidth, view);

/**
 * Which part of the data a chart shows: the time view and the hand-scaled price range.
 * `view` is what was asked for, `shown` is that view limited to the plot it was last drawn in,
 * so a plot that is narrow for a moment loses nothing. Interaction continues from `shown`.
 * `width` is the plot width in CSS pixels, 0 while unknown; `length` is the number of bars.
 */
export class ViewState {
  view: View;
  shown: View;
  manualRange: PriceRange | null = null;
  held: HeldScale | null = null; // while something in the pane is pressed or dragged
  changes = 0; // counts what moves the time view, except for bars added at the ends

  private config: ChartConfig['view'];

  /** `barWidth` counts as a zoom of the user. It comes from a storage, so it can be anything. */
  constructor(config: ChartConfig['view'], barWidth?: unknown) {
    this.config = config;
    this.view = this.shown = { barWidth: startingBarWidth(barWidth, config), rightOffset: config.rightBars };
  }

  /** What a user has zoomed to stays, unless the chart is told another bar width or a limit that forbids it. */
  configure(config: ChartConfig['view']): void {
    const wanted = config.barWidth === this.config.barWidth ? this.shown.barWidth : config.barWidth;
    const barWidth = limitBarWidth(wanted, config);
    this.config = config;
    if (barWidth === this.shown.barWidth) {
      return;
    }
    this.changes++;
    this.view = { ...this.view, barWidth };
    this.shown = { ...this.shown, barWidth };
  }

  /** For new data: the bar width stays. */
  reset(): void {
    this.changes++;
    this.view = this.shown = { ...this.shown, rightOffset: this.config.rightBars };
    this.manualRange = null;
    this.held = null;
  }

  /** Returns the part of dx that was applied: the view stops at the ends of the data. */
  pan(dx: number, dy: number, layout: FrameLayout | null, length: number, tickSize: number): number {
    this.changes++;
    const before = this.shown;
    this.view = this.shown = this.clamped(pan(before, dx), layout?.width ?? 0, length);
    const axis = layout?.panes[0]!.axis;
    // Several events can come between two frames, so this range can be newer than the axis that was drawn.
    if (this.manualRange && axis?.height) {
      this.manualRange = axis.with({ range: this.manualRange }).moved(dy, { auto: layout!.auto!, tickSize });
    }
    return (before.rightOffset - this.shown.rightOffset) * before.barWidth;
  }

  zoom(x: number, factor: number, width: number, length: number): void {
    this.changes++;
    this.view = this.shown = this.clamped(zoomAt(this.shown, width, x, factor, this.config), width, length);
  }

  scalePrice(factor: number, layout: FrameLayout | null, bars: readonly Bar[], tickSize: number): void {
    const { visible, auto, panes } = layout ?? {};
    const axis = panes?.[0]!.axis;
    if (!visible || !auto || !axis || !(factor > 0) || !bars[visible.to]) {
      return;
    }
    this.manualRange = axis.with({ range: this.manualRange ?? axis.range }).scaled(factor, { auto, tickSize });
  }

  /** After a scale by hand, but not during a drag. Returns whether they do. */
  fitPrices(): boolean {
    if (!this.held) {
      this.manualRange = null;
    }
    return !this.held;
  }

  /** After a frame: a hand-scaled range that has no place on the scale that was drawn is gone, and the prices fit again. */
  settle({ visible, scale }: FrameLayout, tickSize: number): void {
    if (this.manualRange && visible && !this.held) {
      this.manualRange = placed(this.manualRange, scale.logarithm, tickSize);
    }
  }

  toLatest(): void {
    this.changes++;
    this.view = this.shown = { ...this.shown, rightOffset: this.config.rightBars };
  }

  /** To a view that has been worked out for the plot. */
  place(view: View): void {
    this.changes++;
    this.view = this.shown = view;
  }

  append(appended: number): void {
    this.view = afterAppend(this.view, appended);
    this.shown = afterAppend(this.shown, appended);
  }

  /**
   * Time of the oldest bar in a plot, or of one that comes `history` bars before it, if there are so many.
   * Null while the last bar is in the plot too, or none: then no older place is lost.
   */
  oldestNeeded(bars: readonly Bar[], width: number, history: number): number {
    const range = visibleRange(this.shown, width, bars.length);
    if (!range || range.to === bars.length - 1) {
      return Infinity;
    }
    return bars[Math.max(0, Math.floor(range.from - history))]!.time;
  }

  /** For the same symbol loaded again: zoom and place stay. */
  replace(before: readonly Bar[], after: readonly Bar[], width: number): void {
    this.changes++;
    this.view = keepPlace(this.view, before, after, this.config.rightBars);
    this.shown = keepPlace(this.shown, before, after, this.config.rightBars);
    const { manualRange: range } = this;
    if (!range) {
      return;
    }
    // After a split, or at another time, the plot could be empty.
    const { from, to } = visibleRange(this.shown, width, after.length) ?? { from: 0, to: -1 };
    const seen = after.slice(from, to + 1).some((bar) => bar.low <= range.max && bar.high >= range.min);
    if (!seen) {
      this.manualRange = null;
    }
  }

  /** Limits the wanted view to a plot, keeping bars inside it. True if what is shown moved. */
  fit(width: number, length: number): boolean {
    const { rightOffset } = this.shown;
    this.shown = this.clamped(this.view, width, length);
    return this.shown.rightOffset !== rightOffset;
  }

  private clamped(view: View, width: number, length: number): View {
    // Without a plot size the clamp would cut a positive right offset.
    return width ? clampView(view, width, length) : view;
  }
}
