import { lookInside, type InsideChart } from './inside-rules.ts';
import { withChanges } from './known-options.ts';
import type { ChartModule } from './module-types.ts';
import { places } from './places.ts';
import { because } from './tell-page.ts';
import { timeTravel } from './time-travel.ts';
import type { ChartState } from './types.ts';
import { areSameBars, barsOf, changedFrom, type LoadedBars } from './view/bars.ts';
import { pressOf, type ChartPress } from './view/press.ts';
import { areSamePrices, pricesOf, setPrices, type ShownPrices, type WantedPrices } from './view/prices.ts';
import { areSameTimes, showTimes, timesOf, type ShownTimes, type WantedTimes } from './view/times.ts';
import { Watched } from './view/watched.ts';

export type { ChartModule } from './module-types.ts';
export type { LoadedBars } from './view/bars.ts';
export type { ChartPress } from './view/press.ts';
export type { ShownPrices, WantedPrices } from './view/prices.ts';
export type { ShownTimes, WantedTimes } from './view/times.ts';

export interface ViewOptions {
  /**
   * A click or a tap that nothing else has taken: no drawing, line or label, no tool or module, and no drag. For example for an
   * order at that price.
   */
  readonly onPress?: ((press: ChartPress) => void) | undefined;
}

export interface ViewApi {
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(changes: Partial<ViewOptions>): void;
  /** Which part of the time the plot shows. */
  readonly times: {
    /** As the last frame has drawn it. Null: there is no picture. */
    readonly now: ShownTimes | null;
    /**
     * Shows these times from edge to edge. It loads older bars for them. False: the bars do not reach back so far, which the chart then
     * says, the zoom does not go so far, or somebody has moved the chart meanwhile. False at once while the "status" of the chart is
     * 'failed'. If it loads later, it still shows them.
     */
    set(times: WantedTimes): Promise<boolean>;
    /** Calls `listener` at once, and after each frame that shows others. Returns what ends it. */
    watch(listener: (now: ShownTimes | null) => void): () => void;
  };
  /** Which prices the axis of the main pane shows, from its lower end to its upper one. */
  readonly prices: {
    readonly now: ShownPrices | null;
    /**
     * Fixes the range, or lets it fit the bars again with `isAuto: true`. A fixed one stays until somebody changes it, or another symbol
     * or interval is chosen. A logarithm has no place for 0 and below: there the prices fit the bars.
     */
    set(prices: WantedPrices): void;
    watch(listener: (now: ShownPrices | null) => void): () => void;
  };
  /** What the chart has loaded, for a table or a figure of the page. */
  readonly bars: {
    readonly now: LoadedBars | null;
    /**
     * `changedFrom` is the first bar that is another one than at the call before, 0 for the first call. With a new price that is the last
     * one alone. It equals the number of bars if only `complete` has changed.
     */
    watch(listener: (now: LoadedBars | null, changedFrom: number) => void): () => void;
  };
}

function withOptions(current: Partial<ViewOptions>, changes: Partial<ViewOptions>): Partial<ViewOptions> {
  const options = withChanges<ViewOptions>('view', ['onPress'], current, changes);
  if (options.onPress !== undefined && typeof options.onPress !== 'function') {
    throw new TypeError('view: "onPress" has to be a function');
  }
  return options;
}

type OwnPress = Parameters<InsideChart['controls']['presses']['add']>[0];

const partOf = <T extends object, Set>(watched: Watched<T>, set: Set) =>
  Object.freeze({
    get now() {
      return watched.now;
    },
    set,
    watch: (listener: (now: T | null) => void) => watched.watch(listener),
  });

/** For the code of the page: which part of the chart is in sight, to read, to change and to hear of. It shows nothing itself. */
export function view(options: ViewOptions = {}): ChartModule<'view', ViewApi> {
  const first = withOptions({}, options);
  return {
    name: 'view',
    attach(chart) {
      const times = new Watched<ShownTimes>(areSameTimes, chart.reportError);
      const prices = new Watched<ShownPrices>(areSamePrices, chart.reportError);
      const bars = new Watched<LoadedBars>(areSameBars, chart.reportError);
      const travel = timeTravel(chart, places);
      let inside: InsideChart | undefined; // a chart that could not start has none
      let settings = first;
      let end = () => {};
      let hasLeft = false; // only the functions of the API itself are guarded then, not those of its parts
      lookInside(chart, (given) => {
        inside = given;
        const { picture, viewState, loader, controls } = given;
        let state!: ChartState;
        let seen: typeof picture.drawn | undefined;
        const read = () => {
          const { drawn } = picture;
          // Such as a frame with another crosshair.
          if (drawn === seen) {
            return;
          }
          seen = drawn;
          times.put(timesOf(drawn));
          prices.put(pricesOf(drawn, viewState));
          bars.put(barsOf(drawn, loader, state));
          for (const each of [times, prices, bars]) {
            each.tell();
          }
        };
        const pressed: OwnPress = (at, event) => {
          if (!settings.onPress) {
            return;
          }
          const press = pressOf(given, state.interval, at, event);
          try {
            if (press) {
              settings.onPress(press);
            }
          } catch (cause) {
            chart.reportError(because('view: "onPress" threw', cause));
          }
        };
        picture.watchers.add(read);
        controls.presses.add(pressed);
        // Without the old bars there is no frame until the new ones are there.
        chart.watch((next) => {
          state = next;
          read();
        });
        end = () => {
          inside = undefined;
          picture.watchers.delete(read);
          controls.presses.delete(pressed);
        };
      });
      return {
        api: {
          update(changes) {
            settings = withOptions(settings, changes);
          },
          times: partOf(times, (wanted: WantedTimes) => (hasLeft ? Promise.resolve(false) : showTimes(travel, wanted))),
          prices: partOf(prices, (wanted: WantedPrices) => {
            if (!hasLeft) {
              setPrices(inside, wanted);
            }
          }),
          bars: Object.freeze({
            get now() {
              return bars.now;
            },
            watch: (listener: Parameters<ViewApi['bars']['watch']>[0]) =>
              bars.watch((now, before) => listener(now, changedFrom(now, before))),
          }),
        },
        cleanup() {
          hasLeft = true;
          end();
          for (const each of [times, prices, bars]) {
            each.end();
          }
          travel.end();
        },
      };
    },
  };
}
