import type { DrawnData, FrameLayout, Places, PlacesChart, ShownPlace } from '../place-rules.ts';
import { autoRange, placed } from '../scale/price-axis.ts';
import { countFirst } from '../time/count.ts';
import { hasEnded } from '../time/periods.ts';
import { filling, showing } from './showing.ts';

/** Pages of older bars that a call may load if it does not say how many. */
const PAGES = 5;
/** The axis gets another width with the prices of a range. So often the range is fitted to that. */
const FITS = 3;

interface Asked {
  readonly place: ShownPlace;
  readonly module: { readonly left: boolean };
  readonly answer: (isShown: boolean) => void;
  changes: number; // of the view, when nobody else had moved it
  moved: boolean; // the times are in the plot
  isWhole: boolean; // all of them
  pages: number; // that are left
  first: number | undefined; // time of the oldest bar
  width: number; // of the plot that the times fill
  fits: number; // that are left
}

const { isFinite } = Number;
const ends = (one: number | undefined, other: number | undefined) =>
  one === undefined && other === undefined
    ? null
    : ([Math.min(one ?? other!, other ?? one!), Math.max(one ?? other!, other ?? one!)] as const);

/** Brings times and prices into the plot. It moves the view only at the end of a frame, and never away from a trader who moves it too. */
export class ShowPlace implements Places {
  private asked: Asked | null = null;
  private readonly chart: PlacesChart;

  constructor(chart: PlacesChart) {
    this.chart = chart;
  }

  ask(place: ShownPlace, module: { readonly left: boolean }): Promise<boolean> {
    this.end();
    const { from, to, low, high, pages = PAGES, rightBars = 0 } = place === 'latest' ? {} : place;
    const given = [from, to, low, high].filter((each) => each !== undefined);
    if (place !== 'latest' && (!given.length || ![...given, rightBars].every(isFinite))) {
      return Promise.resolve(false);
    }
    return new Promise((answer) => {
      this.asked = {
        place,
        module,
        answer,
        changes: this.chart.viewState.changes,
        moved: false,
        isWhole: true,
        pages,
        first: undefined,
        width: 0,
        fits: FITS,
      };
      this.chart.redraw();
    });
  }

  end(isShown = false): void {
    const { asked } = this;
    this.asked = null;
    asked?.answer(isShown);
  }

  settle(layout: FrameLayout, data: DrawnData): boolean {
    const { asked } = this;
    if (!asked) {
      return false;
    }
    const { viewState } = this.chart;
    if (asked.module.left || viewState.changes !== asked.changes || viewState.held) {
      this.end();
    } else if (
      !asked.moved ||
      (asked.place !== 'latest' && asked.place.fills && asked.width !== layout.width && asked.fits > 0)
    ) {
      return this.moveTimes(asked, layout, data);
    } else {
      this.movePrices(asked, layout, data);
    }
    return false;
  }

  private moveTimes(
    asked: Asked,
    layout: FrameLayout,
    { bars, interval, complete, future, fromSunday }: DrawnData,
  ): boolean {
    const { viewState, redraw } = this.chart;
    const limits = this.chart.limits();
    const { place } = asked;
    const times = place === 'latest' ? null : ends(place.from, place.to);
    if (times && times[0] < bars[0]!.time) {
      if (asked.first !== undefined && bars[0]!.time < asked.first) {
        asked.pages--;
      }
      asked.first = bars[0]!.time;
      if (!complete && asked.pages > 0) {
        return true;
      }
      this.end();
      return false;
    }
    if (place === 'latest') {
      viewState.toLatest();
    } else if (times) {
      const last = bars.length - 1;
      const farthest = last + Math.ceil(layout.width / limits.minBarWidth);
      const indexOf = (time: number) => {
        let index = countFirst(bars.length, (i) => bars[i]!.time <= time) - 1;
        if (index === last && future) {
          while (index < farthest && future(index + 1) <= time) {
            index++;
          }
        }
        return index;
      };
      const begun = indexOf(times[0]);
      const isOver = begun < last && hasEnded(bars, begun, times[0], interval, fromSunday);
      // The view can never leave the last bar.
      const from = Math.min(last, isOver ? begun + 1 : begun);
      const { fills } = place;
      const span = { from, to: fills && place.to === undefined ? last : Math.max(from, indexOf(times[1])) };
      const free =
        !fills || span.to !== last ? 0 : (place.rightBars ?? (place.to === undefined ? limits.rightBars : 0));
      const filled = fills && filling(layout.width, bars.length, { ...span, free }, limits);
      if (filled) {
        asked.isWhole = filled.isWhole;
      }
      const view = filled ? filled.view : showing(viewState.shown, layout.width, bars.length, span, limits);
      if (!view) {
        this.end();
        return false;
      }
      if (view !== viewState.shown) {
        viewState.place(view);
      }
    }
    asked.moved = true;
    asked.width = layout.width;
    asked.fits--;
    asked.changes = viewState.changes;
    // The prices fit the bars that are in the plot, and those are others with the next frame.
    redraw();
    return false;
  }

  private movePrices(
    { place, isWhole }: Asked,
    { panes, scale: { logarithm } }: FrameLayout,
    { bars, tickSize }: DrawnData,
  ): void {
    const { viewState } = this.chart;
    const margin = this.chart.margin();
    const now = panes[0]!.axis?.range;
    const { low, high } = place === 'latest' ? bars.at(-1)! : place;
    // On a logarithm 0 has no place.
    const prices = ends(
      ...([low, high].map((each) => (each !== undefined && logarithm && each <= 0 ? undefined : each)) as [
        number?,
        number?,
      ]),
    );
    if (now && prices && margin !== null && (prices[0] < now.min || prices[1] > now.max)) {
      const wanted = { ...bars.at(-1)!, low: Math.min(now.min, prices[0]), high: Math.max(now.max, prices[1]) };
      const range = placed(autoRange([wanted], 0, 0, tickSize, margin, null, logarithm), logarithm, tickSize);
      if (range) {
        viewState.manualRange = range;
        this.chart.redraw();
      }
    }
    this.end(isWhole);
  }
}
