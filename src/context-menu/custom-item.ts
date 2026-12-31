import type { ChartModule, MenuPlace, ModuleChart } from '../module-types.ts';
import type { ChartState } from '../types.ts';

/** What an item of the page can do with the chart. */
export interface MenuItemChart extends Pick<ModuleChart, 'text' | 'update'> {
  /** As it is now. */
  readonly state: ChartState;
}

export interface CustomMenuItemOptions<Name extends string = string> {
  /** The key of its API, as in `chart.modules.alert`, and of the item. Each item in a chart needs one of its own. */
  name: Name;
  /** Translated if the language has it. */
  label: string;
  /** The `d` of an SVG path of lines, drawn in a square of 24. */
  icon?: string | undefined;
  /** In which places it stands. Default: in the plot of the prices, where `price` is a number. */
  where?: ((place: MenuPlace) => boolean) | undefined;
  /** `place` is where the menu was opened. What it throws reaches `onError`. `signal` aborts when the item or the chart goes. */
  onPress(chart: MenuItemChart, place: MenuPlace, signal: AbortSignal): unknown;
}

export interface CustomMenuItemApi {
  /** What is missing stays as it is, `undefined` puts an option back to its default. Counts from the next menu on. */
  update(changes: Partial<Omit<CustomMenuItemOptions, 'name'>>): void;
}

type Settings = Omit<CustomMenuItemOptions, 'name'>;

function withOptions(name: string, current: Partial<Settings>, changes: Partial<Settings>): Settings {
  const wrong = (reason: string) => new TypeError(`customMenuItem "${name}": ${reason}`);
  if (typeof changes !== 'object' || changes === null) {
    throw wrong('options must be an object');
  }
  const { label, icon, where, onPress, ...rest } = { ...current, ...changes };
  const [unknown] = Object.keys(rest);
  if (unknown !== undefined) {
    throw wrong(`unknown option "${unknown}"`);
  }
  if (typeof label !== 'string' || !label.trim()) {
    throw wrong('"label" must be a text');
  }
  if (icon !== undefined && (typeof icon !== 'string' || !/^\s*m/i.test(icon))) {
    throw wrong('"icon" must be the "d" of an SVG path');
  }
  if (where !== undefined && typeof where !== 'function') {
    throw wrong('"where" must be a function');
  }
  if (typeof onPress !== 'function') {
    throw wrong('"onPress" must be a function');
  }
  return { label, icon, where, onPress };
}

/** An item of the page in the menu of `contextMenu`, where nothing lies under the pointer. Throws for a wrong option. */
export function customMenuItem<const Name extends string>({
  name,
  ...options
}: CustomMenuItemOptions<Name>): ChartModule<Name, CustomMenuItemApi> {
  if (typeof name !== 'string' || !name) {
    throw new TypeError('customMenuItem: "name" must be a text');
  }
  const initial = withOptions(name, {}, options);
  return {
    name,
    attach(module) {
      const { addMenu, reportError, text, update, watch } = module;
      let settings = initial;
      let state!: ChartState;
      const life = new AbortController();
      watch((next) => void (state = next));
      const chart: MenuItemChart = Object.freeze({
        get state() {
          return state;
        },
        text,
        update,
      });
      const press = async ({ onPress }: Settings, place: MenuPlace) => {
        try {
          await onPress(chart, place, life.signal);
        } catch (error) {
          // What the signal has stopped is no failure.
          if (!life.signal.aborted) {
            reportError(error);
          }
        }
      };
      addMenu({
        items(place) {
          const { label, icon, where = ({ area, price }) => area === 'plot' && price !== null } = settings;
          const pressed = settings;
          return where(place)
            ? { items: [{ key: name, label: text(label), icon, run: () => void press(pressed, place) }] }
            : null;
        },
      });
      return {
        api: { update: (changes) => void (settings = withOptions(name, settings, changes)) },
        cleanup: () => life.abort(),
      };
    },
  };
}
