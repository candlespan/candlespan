import { systemClock } from './clock.ts';
import { isPlace, noPlace, type ControlPlace } from './controls/place.ts';
import type { Surface } from './controls/surface.ts';
import { withChanges } from './known-options.ts';
import { layoutsMenu, undoText, type LayoutsMenu } from './layouts/menu.ts';
import { Layouts } from './layouts/store.ts';
import type { LayoutsHere, LayoutStorage, LayoutStore } from './layouts/types.ts';
import { showUndoRow } from './legend-rows/undo-row.ts';
import type { ChartModule, ModuleTable } from './module-types.ts';
import { pageErrors } from './page-errors.ts';
import type { ChartError, ChartState } from './types.ts';

export type {
  ChartWithLayouts,
  EarlierLayout,
  JoinedChart,
  Json,
  LayoutAnswer,
  LayoutCall,
  LayoutChange,
  LayoutInList,
  LayoutRow,
  LayoutsHere,
  LayoutsRefused,
  LayoutsState,
  LayoutStorage,
  LayoutStore,
  PageHere,
  StoredChart,
  StoredLayout,
  StoredPerson,
  TextsHere,
} from './layouts/types.ts';
export { applyLayouts } from './layouts/rules.ts';
export type { ShownText } from './text.ts';
export type { ChartModule } from './module-types.ts';
export type { ChartError } from './types.ts';

export interface LayoutStoreOptions {
  /** What this browser keeps: `localLayouts(user.id)`. */
  readonly here: LayoutsHere;
  /** Your server. What this browser has goes there by itself, and stays in the browser too. Missing: only this browser has them. */
  readonly storage?: LayoutStorage | undefined;
  /** A listener or a storage of yours has thrown. Default: `console.error`. */
  readonly onError?: ((error: ChartError) => void) | undefined;
}

/** The layouts of one trader: `layoutStore({ here: localLayouts(user.id) })`. One for all charts of the page. */
export function layoutStore({ here, onError, storage }: LayoutStoreOptions): LayoutStore {
  if (!here) {
    throw new TypeError('layoutStore: "here" has to be what this browser keeps, for example localLayouts(…)');
  }
  return new Layouts(
    here,
    pageErrors('layouts', () => onError),
    Date.now,
    storage,
  );
}

export interface LayoutsOptions {
  readonly store: LayoutStore;
  /** The name of this chart in a layout, the same on every visit and another one for each chart. */
  readonly chart: string;
  /** False: only your page opens layouts. Default true. */
  readonly controls?: boolean | undefined;
  /** 'top', 'end' or an element of the page. Default 'end'. */
  readonly place?: ControlPlace | undefined;
}

/** `open()` shows the list of the layouts. */
export interface LayoutsApi extends Surface {
  /** What is missing stays as it is, `undefined` puts an option back to its default. The `store` and the `chart` cannot change. */
  update(changes: Pick<LayoutsOptions, 'controls' | 'place'>): void;
}

function withOptions(current: Partial<LayoutsOptions>, changes: Partial<LayoutsOptions>) {
  const options = withChanges<LayoutsOptions>('layouts', ['store', 'chart', 'controls', 'place'], current, changes);
  const { store, chart: name, controls = true, place = 'end' } = options;
  if (typeof (store as Partial<LayoutStore> | undefined)?.join !== 'function') {
    throw new TypeError('layouts: "store" has to be a layoutStore(…)');
  }
  if (typeof name !== 'string' || !name) {
    throw new TypeError('layouts: "chart" has to be a text that is not empty');
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`layouts: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`layouts: ${noPlace(place)}`);
  }
  return { options, store: store!, name, controls, place };
}

/**
 * Keeps all that a trader sets in this chart in the open layout, in place of `saved` and `onSave` of the page, and has a button with the
 * list of layouts. Throws for a wrong option.
 */
export function layouts(options: LayoutsOptions): ChartModule<'layouts', LayoutsApi> {
  const first = withOptions({}, options);
  const { store, name } = first;
  return {
    name: 'layouts',
    title: 'Layouts',
    attach(chart) {
      const { text, update, watch, whole } = chart;
      let settings = first;
      let state!: ChartState;
      let linked: ModuleTable | undefined;
      whole.settings.watchTables((tables) => (linked = tables.find((table) => table.name === 'linked')));
      const joined = store.join(name, {
        state: () => state,
        settings: () => whole.saving.now,
        sharesSymbol: () => linked?.settings.now.symbol === true,
        show: (saved) => whole.saving.open(saved),
        go: update,
        hold: (run) => whole.hold(run),
      });
      // shortcut: what somebody has set before a lazy `layouts` was there is gone, put it together if a slow page shows that.
      whole.saving.open(joined.saved);
      whole.saving.watch(joined.changed, joined.isNew);

      let removedHere: object | null = null;
      let menu: LayoutsMenu | undefined;
      let takeOff = () => {};
      const placeMenu = () => {
        takeOff();
        menu?.destroy();
        menu = undefined;
        takeOff = () => {};
        menu = layoutsMenu(store, chart, () => {
          removedHere = store.state.canUndo;
          row.show();
        });
        menu.show(state);
        if (settings.controls) {
          takeOff = chart.addElement(settings.place, menu.element);
        }
      };
      const listening: (() => void)[] = [];
      const row = showUndoRow(
        chart,
        { watch: (listener) => listening.push(() => listener(true)) },
        {
          // In the chart where it was removed, and not in all four.
          last: () => (store.state.canUndo === removedHere ? store.state.canUndo : null),
          labelOf: (last) => undoText(text, last, last.name ?? text('My layout')),
          isOn: () => settings.controls,
          undo: () => store.undo(),
        },
        systemClock,
      );
      watch((next) => {
        state = next;
        joined.moved(next);
        menu?.show(next);
      });
      const unwatch = store.watch(() => {
        menu?.show(state);
        for (const tell of listening) {
          tell();
        }
      });
      placeMenu();
      return {
        api: {
          get isOpen() {
            return !!menu?.isOpen;
          },
          open: (at) => menu?.open(at),
          close: () => menu?.close(),
          update(changes) {
            const before = settings;
            const next = withOptions(before.options, changes);
            if (next.store !== store || next.name !== name) {
              throw new TypeError('layouts: "store" and "chart" cannot be updated. Give the chart another module');
            }
            settings = next;
            if (next.controls !== before.controls || next.place !== before.place) {
              placeMenu();
            }
            row.show();
          },
        },
        cleanup() {
          unwatch();
          row.end();
          menu?.destroy();
          joined.leave();
        },
      };
    },
  };
}
