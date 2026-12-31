import { createCapsule } from '../controls/capsule.ts';
import { menuButton, type MenuButtonContent } from '../controls/menu-button.ts';
import type { MenuItem } from '../controls/menu.ts';
import { watchNarrow } from '../controls/narrow.ts';
import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { pageOpener, type Surface } from '../controls/surface.ts';
import { parseInterval } from '../interval.ts';
import { withChanges } from '../known-options.ts';
import type { ChartModule, SettingsApi } from '../module-types.ts';
import { settingsApi } from '../settings-api.ts';
import { because } from '../tell-page.ts';
import type { ChartState, Interval } from '../types.ts';
import { favoriteButtons } from './favorite-buttons.ts';
import { byLength, checkDenied, checkIntervals, inWords, readFavorites, type IntervalSettings } from './intervals.ts';

export type { ChartModule, SettingsApi } from '../module-types.ts';
export type { IntervalSettings } from './intervals.ts';

export interface IntervalMenuOptions {
  /** What is offered of the intervals that the symbol has. Default: all of them. */
  readonly available?: readonly Interval[] | undefined;
  /**
   * Those that this customer does not have, each with the reason: `{ '1s': 'Not for your account' }`. The list and the favorites show
   * them, with a lock in the list, and nobody can pick one there. Your page still can, and one that the chart already has stays.
   */
  readonly denied?: { readonly [Each in Interval]?: string | undefined } | undefined;
  /** Called when a trader presses a denied one, for example to explain it. Without it nothing can be pressed there. */
  readonly onDenied?: ((interval: Interval) => void) | undefined;
  /** Until the trader has set his own. Default: 1m, 5m, 15m, 1h, 4h and 1D. */
  readonly favorites?: readonly Interval[] | undefined;
  /** 'top', 'end' or an element of the page. Default 'end'. */
  readonly place?: ControlPlace | undefined;
  /** False: no buttons, only `open()` of your page shows the list. Default `true`. */
  readonly controls?: boolean | undefined;
}

/** `open()` shows the list of the intervals. `update` takes the options of `intervalMenu`. Its `favorites` can also have the form of `now`. */
export interface IntervalMenuApi extends Omit<SettingsApi<IntervalSettings>, 'update'>, Surface {
  /**
   * What is missing stays as it is, `undefined` puts an option back to its default. The `favorites` are what counts until the trader
   * sets a star.
   */
  update(
    changes: Omit<IntervalMenuOptions, 'favorites'> & {
      readonly favorites?: IntervalMenuOptions['favorites'] | IntervalSettings['favorites'];
    },
  ): void;
}

const FAVORITES: readonly Interval[] = ['1m', '5m', '15m', '1h', '4h', '1D'];

/** The key of an item that is no interval. */
const DEFAULT = '';

function withOptions(current: Partial<IntervalMenuOptions>, changes: Partial<IntervalMenuOptions>) {
  const options = withChanges<IntervalMenuOptions>(
    'intervalMenu',
    ['available', 'denied', 'onDenied', 'favorites', 'place', 'controls'],
    current,
    changes,
  );
  const { available, denied = {}, onDenied, favorites = FAVORITES, place = 'end', controls = true } = options;
  if (typeof controls !== 'boolean') {
    throw new TypeError(`intervalMenu: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (onDenied !== undefined && typeof onDenied !== 'function') {
    throw new TypeError(`intervalMenu: "onDenied" must be a function, got ${typeof onDenied}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`intervalMenu: ${noPlace(place)}`);
  }
  return {
    options,
    place: controls && place,
    denied: checkDenied(denied),
    offers: available === undefined ? undefined : checkIntervals('available', available),
    favorites: checkIntervals('favorites', favorites).map((key) => ({ key })),
  };
}

/** A button that opens a list of the intervals, and beside it those that the trader has given a star. Throws for a wrong option. */
export function intervalMenu(
  options: IntervalMenuOptions = {},
): ChartModule<'intervalMenu', IntervalMenuApi, IntervalSettings> {
  const first = withOptions({}, options);
  return {
    name: 'intervalMenu',
    title: 'Interval',
    settings: { favorites: { default: first.favorites, read: readFavorites, home: 'person' } },
    attach(chart) {
      const { settings, text, update } = chart;
      let current = first;
      let state: ChartState;
      let known: readonly Interval[] | undefined; // of the symbol, or of the one before while it loads
      let laidOut = settings.now.favorites;
      let [narrow, isOpen] = [false, false];

      const offered = (list: readonly Interval[]) =>
        byLength(current.offers ? list.filter((each) => current.offers!.includes(each)) : list);

      /** For an item of the list. */
      const lockOf = (key: string): Pick<MenuItem, 'locked' | 'off'> => {
        const reason = current.denied.get(key);
        return reason === undefined ? {} : { locked: text(reason), off: current.options.onDenied ? undefined : '' };
      };

      const content = (shortcuts: readonly Interval[], here: readonly Interval[]): MenuButtonContent => {
        const { interval, language } = state;
        const stars = settings.now.favorites.map(({ key }) => key);
        const days = text('Days and longer');
        const lengths = { s: text('Seconds'), m: text('Minutes'), h: text('Hours'), D: days, W: days, M: days };
        const group = (list: readonly Interval[], headingOf: (each: Interval) => string): MenuItem[] =>
          list.map((key, i) => ({
            key,
            label: text(key),
            ...lockOf(key),
            choice: { is: 'one', on: key === interval },
            // What the page has fixed is no setting of the trader.
            star: settings.fixed.length
              ? undefined
              : { on: stars.includes(key), label: `${text('Favorite')}, ${inWords(key, language.locale)}` },
            heading: i && headingOf(list[i - 1]!) === headingOf(key) ? undefined : headingOf(key),
          }));
        const above = narrow ? shortcuts.filter((each) => here.includes(each)) : [];
        return {
          // Beside its favorites only an interval that is none of them has to be said.
          name: text('Interval'),
          caption: !narrow && shortcuts.includes(interval) ? '' : text(interval),
          label: `${text('Interval')}, ${inWords(interval, language.locale)}`,
          icon: '',
          word: true,
          items: [
            ...group(above, () => text('Favorites')),
            ...group(
              here.filter((each) => !above.includes(each)),
              (each) => lengths[parseInterval(each).unit],
            ),
            ...(settings.from.favorites === 'page' ? [] : [{ key: DEFAULT, label: text('Default'), line: true }]),
          ],
        };
      };

      const draw = () => {
        // While the list is open nothing moves, neither in it nor above it, or the next press would meet something else.
        if (!isOpen) {
          laidOut = settings.now.favorites;
        }
        const shortcuts = offered(laidOut.map(({ key }) => key));
        const here = known ? offered(known) : (current.offers ?? shortcuts);
        menu.show(content(shortcuts, here));
        const shown = (narrow ? [] : shortcuts).map((key) => {
          const isGone = !here.includes(key);
          const { locked, off } = lockOf(key);
          const title = isGone ? text('Not for this symbol') : (locked ?? inWords(key, state.language.locale));
          return {
            key,
            label: text(key),
            title,
            pressed: key === state.interval,
            pale: isGone || locked !== undefined,
            off: isGone || off !== undefined,
          };
        });
        beside.show(text('Favorites'), shown);
      };

      const pick = (key: string) => {
        if (key === DEFAULT) {
          settings.set({ favorites: undefined });
        } else if (!current.denied.has(key)) {
          update({ interval: key as Interval });
        } else {
          try {
            current.options.onDenied?.(key as Interval);
          } catch (cause) {
            chart.reportError(because('"onDenied" threw', cause));
          }
        }
      };
      // Below a narrow chart it is the first button.
      const root = createCapsule({ 'data-leads': '' });
      const menu = menuButton(
        {
          width: 190,
          phone: true,
          stays: true,
          pick,
          star(key) {
            const { favorites } = settings.now;
            const others = favorites.filter((each) => each.key !== key);
            settings.set({
              favorites: others.length < favorites.length ? others : [...favorites, { key: key as Interval }],
            });
          },
          toggled(open) {
            isOpen = open;
            draw();
          },
        },
        { name: '', caption: '', items: [] },
      );
      const beside = favoriteButtons({ pick, leave: () => chart.focus() });
      root.append(beside.element, menu.element);
      chart.watch((next) => {
        state = next;
        known = next.info?.intervals ?? known;
        draw();
      });
      settings.watch(draw);
      const unwatch = watchNarrow(root, (isNarrow) => {
        narrow = isNarrow;
        draw();
      });
      const stand = () => (current.place ? chart.addElement(current.place, root) : () => {});
      let takeOff = stand();
      const cleanup = () => {
        unwatch();
        menu.destroy();
      };
      const openerOf = pageOpener(chart);
      const opens: Surface = {
        get isOpen() {
          return isOpen;
        },
        open: (at) => menu.open(openerOf(at, menu.opener)),
        close: () => menu.close(),
      };
      const api = Object.assign(
        Object.defineProperties(
          settingsApi(chart),
          Object.getOwnPropertyDescriptors(opens),
        ) as SettingsApi<IntervalSettings> & Surface,
        {
          update(changes: Parameters<IntervalMenuApi['update']>[0]) {
            const { favorites } = changes;
            const before = current;
            const keys = Array.isArray(favorites)
              ? favorites.map((each: Interval | { key: Interval }) => (typeof each === 'string' ? each : each.key))
              : favorites;
            current = withOptions(
              before.options,
              'favorites' in changes
                ? { ...changes, favorites: keys as readonly Interval[] }
                : (changes as IntervalMenuOptions),
            );
            if ('favorites' in changes) {
              settings.setDefaults({ favorites: current.favorites });
            }
            if (current.place !== before.place) {
              menu.close();
              takeOff();
              takeOff = stand();
            }
            draw();
          },
        },
      );
      return { api, cleanup };
    },
  };
}
