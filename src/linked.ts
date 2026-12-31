import type { ChartModule, CrosshairAt, SettingsApi } from './module-types.ts';
import { Group, type LinkedSettings, type Member } from './linked/group.ts';
import { sharedBar, type Market } from './linked/shared-bar.ts';
import { links } from './links.ts';
import { settingsApi } from './settings-api.ts';
import { changesOf, checkField } from './settings-check.ts';
import { sessionsIn, type Sessions } from './time/sessions.ts';
import type { Bar, ChartState, Interval, SymbolInfo } from './types.ts';

export type { LinkedSettings } from './linked/group.ts';
export type { ChartModule, SettingsApi } from './module-types.ts';

/** What charts share until a trader has set something else for one of them. */
export interface LinkedOptions {
  /** Default true. */
  readonly symbol?: boolean | undefined;
  /** Default false: each chart has an interval of its own. */
  readonly interval?: boolean | undefined;
  /** Default true. */
  readonly crosshair?: boolean | undefined;
}

/** Of one chart. `watch` tells of `active` too. */
export interface LinkedApi extends SettingsApi<LinkedSettings> {
  readonly isActive: boolean;
  /** Makes it the active one, as a press in it. */
  activate(): void;
}

/** One object for the `modules` of several charts. */
export interface Linked extends ChartModule<'linked', LinkedApi, LinkedSettings> {
  /** Of the active chart, for your header, watchlist and ticket. Null: there is no chart yet. */
  readonly activeChart: ChartState | null;
  /** Calls it now, and when another chart is the active one or its state is another one. All linked charts have their change by then. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** As if the trader had chosen it in the active chart: those that are linked to it follow. For a watchlist. */
  set(changes: { readonly symbol?: string | undefined; readonly interval?: Interval | undefined }): void;
  /** An element of your page, at any time: the row of the active chart stands in it. Null: every chart has its own. Fits as a `ref` of React. */
  readonly placeRow: (element: HTMLElement | null) => void;
}

const TABLE = {
  symbol: { type: 'switch', label: 'Symbol', default: true },
  interval: { type: 'switch', label: 'Interval', default: false },
  crosshair: { type: 'switch', label: 'Crosshair', default: true },
} as const satisfies ChartModule<'linked', never, LinkedSettings>['settings'];

/** Where the pointer is, in the chart that has it. */
interface Pointed {
  readonly by: object;
  readonly time: number;
  readonly market: Market;
  readonly symbol: string;
  readonly price: number | null;
}

/**
 * Several charts that share the symbol, the interval or the crosshair, and which of them the trader works on: that one has a frame, and
 * its buttons can stand in one row above all of them. Throws for a wrong option.
 */
export function linked(options: LinkedOptions = {}): Linked {
  const wanted = changesOf('linked', TABLE, options);
  for (const [key, value] of wanted) {
    if (value !== undefined) {
      checkField('linked', key, TABLE[key as keyof LinkedSettings], value);
    }
  }

  const listeners = new Set<() => void>();
  const crossed = new Set<(at: Pointed | null) => void>();
  let page: HTMLElement | null = null;
  let pointed: Pointed | null = null;
  const draws = new Map<Member, () => void>();
  const tell = () => {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
  };
  const group = new Group();
  const point = (by: object, at: Pointed | null) => {
    // One that was left behind elsewhere is not the one that the pointer is at now.
    if (!at && pointed?.by !== by) {
      return;
    }
    pointed = at;
    for (const show of [...crossed]) {
      show(at);
    }
  };

  return {
    name: 'linked',
    title: 'Linked charts',
    settings: TABLE,
    attach(chart) {
      const { main, reportError, settings, update, watch, whole } = chart;
      const { crosshair, mark, placeRow, watchUse } = chart.link(links);
      settings.setDefaults(Object.fromEntries(wanted));
      let state!: ChartState;
      let isActive = false;
      let bars: readonly Bar[] = [];
      let symbol: SymbolInfo | undefined;
      let sessions: Sessions | null = null;
      let market: Market | undefined;
      const own = settingsApi(chart);
      const told = new Set<() => void>();

      const member: Member = {
        state: () => state,
        links: () => settings.now,
        update,
        isTelling: () => whole.isTelling,
        hold: whole.hold,
        tell: () => whole.afterHold(tell),
        show(next, isFramed) {
          mark(isFramed);
          placeRow(page, next);
          if (next === isActive) {
            return;
          }
          isActive = next;
          for (const listener of [...told]) {
            listener();
          }
        },
      };
      draws.set(member, () => placeRow(page, isActive));

      watch((next) => {
        state = next;
        group.changed(member);
      });
      group.join(member);
      settings.watch(() => group.follow(member));
      watchUse(() => group.beginUse(member));

      main.addLayer({
        update(data) {
          ({ bars } = data);
          if (data.symbol !== symbol) {
            sessions = sessionsIn((symbol = data.symbol));
          }
          market = { interval: data.interval, timezone: symbol.timezone, sessions };
          // Older bars that have arrived move all others to another index.
          if (pointed) {
            show(pointed);
          }
        },
        draw() {},
      });
      const show = (at: Pointed | null) => {
        if (at?.by === member) {
          return crosshair.show(null);
        }
        const index = at && market && settings.now.crosshair ? sharedBar(bars, market, at.time, at.market) : null;
        crosshair.show(index === null ? null : { index, price: at!.symbol === symbol!.id ? at!.price : null });
      };
      crossed.add(show);
      settings.watch(() => {
        if (!settings.now.crosshair) {
          point(member, null);
        }
        if (pointed) {
          show(pointed);
        }
      });
      crosshair.watch((at: CrosshairAt | null) => {
        const bar = at && bars[at.index];
        point(
          member,
          bar && market && settings.now.crosshair
            ? { by: member, time: bar.time, market, symbol: symbol!.id, price: at.price }
            : null,
        );
      });

      const safely = (listener: () => void) => () => {
        try {
          listener();
        } catch (error) {
          reportError(error);
        }
      };
      return {
        api: {
          get now() {
            return own.now;
          },
          get from() {
            return own.from;
          },
          get isActive() {
            return isActive;
          },
          watch(listener) {
            const stop = own.watch(listener);
            const tell = safely(listener);
            told.add(tell);
            return () => {
              stop();
              told.delete(tell);
            };
          },
          set: own.set,
          update: own.update,
          activate: () => group.use(member),
        },
        cleanup() {
          crossed.delete(show);
          draws.delete(member);
          point(member, null);
          group.leave(member);
        },
      };
    },
    get activeChart() {
      return group.active?.state() ?? null;
    },
    watch(listener) {
      const own = () => {
        try {
          listener();
        } catch (error) {
          console.error('candlespan: a listener of the linked charts threw', error);
        }
      };
      listeners.add(own);
      own();
      return () => void listeners.delete(own);
    },
    set: (changes) => group.set(changes as Parameters<Group['set']>[0]),
    placeRow(element) {
      page = element;
      for (const draw of [...draws.values()]) {
        draw();
      }
    },
  };
}
