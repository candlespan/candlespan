import { markOpen } from '../controls/open-mark.ts';
import { pageButton } from '../controls/page-button.ts';
import { isElement } from '../controls/place.ts';
import { beforeOpen, type Panel } from '../controls/surface.ts';
import { schemeOfColor } from '../controls/values.ts';
import type { ChartModule, ModuleTable, SettingsApi } from '../module-types.ts';
import { settingsApi } from '../settings-api.ts';
import type { Theme } from '../types.ts';
import { chartPart } from './chart-part.ts';
import { defaultsOf, overOf, readZone, START, type ChartLook, type Scheme } from './look.ts';
import { settingsPanel, settingsSection, type Section } from './settings-form.ts';

export type { ChartModule, SettingsApi } from '../module-types.ts';
export type { ChartLook } from './look.ts';

export interface ChartSettingsOptions {
  /** Default 'side': beside the chart, or below a narrow one. Or an element of the page. */
  readonly place?: 'side' | HTMLElement | undefined;
  /** Above the chart, or in the dock below a narrow one. `false`: only your code opens the form. Default true. */
  readonly controls?: boolean | undefined;
}

/** The page sets its own values with `chart.update({ grid })`. */
export interface ChartSettingsApi extends Omit<SettingsApi<ChartLook>, 'update'>, Panel {
  /** Whether the form is open. `watch` tells of it too. */
  readonly isOpen: boolean;
}

// No plain field shows a time zone. Taken out of TABLE with a rest pattern, they would stay in apps that use only the interval menu.
const TABLE_FIELDS = {
  upOnDark: { type: 'color', label: 'Rising', default: START.upOnDark, home: 'person' },
  downOnDark: { type: 'color', label: 'Falling', default: START.downOnDark, home: 'person' },
  upOnLight: { type: 'color', label: 'Rising', default: START.upOnLight, home: 'person' },
  downOnLight: { type: 'color', label: 'Falling', default: START.downOnLight, home: 'person' },
  grid: { type: 'switch', label: 'Grid', default: true, home: 'person' },
  legend: { type: 'switch', label: 'Values in the legend', default: true, home: 'person' },
} as const;

const TABLE = {
  ...TABLE_FIELDS,
  timezone: { default: 'exchange', read: readZone, home: 'person' },
} as const satisfies ChartModule<'chartSettings', never, ChartLook>['settings'];

const NAME = 'chartSettings';
const SLIDERS =
  'M4 7h9M18 7h2M4 17h2M11 17h9M13 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M6 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'; // in a square of 24
const LOOK = {
  label: 'Settings',
  icon: SLIDERS,
  iconOnly: true,
  place: 'end',
  look: 'quiet',
  disabled: false,
} as const;

/** Asked again each time: on another computer 'local' is the clock of that one, and a laptop travels. */
function localZone(): string | undefined {
  try {
    return readZone(new Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    // A browser that does not know its own zone, or gives one that it does not know.
  }
}

function checked(
  options: ChartSettingsOptions,
): Required<{ [Key in keyof ChartSettingsOptions]: NonNullable<ChartSettingsOptions[Key]> }> {
  const { place = 'side', controls = true, ...rest } = options;
  const [unknown] = Object.keys(rest);
  if (unknown !== undefined) {
    throw new TypeError(`chartSettings: unknown option "${unknown}"`);
  }
  if (place !== 'side' && !isElement(place)) {
    throw new TypeError('chartSettings: "place" must be "side" or an element of the page');
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError('chartSettings: "controls" must be true or false');
  }
  return { place, controls };
}

/**
 * Keeps what a trader wants of the chart itself: the colors of the prices, the grid, the legend and the time zone. Its form has
 * the settings of all other modules too, also of yours. Throws a `TypeError` for a wrong option.
 */
export function chartSettings(
  options: ChartSettingsOptions = {},
): ChartModule<typeof NAME, ChartSettingsApi, ChartLook> {
  const { place, controls: hasButton } = checked(options);
  return {
    name: NAME,
    title: 'Settings',
    settings: TABLE,
    attach(chart) {
      const { settings, setOptions, watchOptions, watch, whole, addElement, text } = chart;
      let scheme: Scheme;
      let theme: Theme; // of the page, without the colors of the trader
      let locale: string | undefined;
      let takeOff: (() => void) | undefined; // while the form is open
      let back: (() => void) | undefined; // what gets the focus when it closes. Undefined: the chart
      let tables: readonly ModuleTable[] = [];
      const sections = new WeakMap<ModuleTable, Section>();
      const told = new Set<() => void>();

      const button = pageButton(chart, () => {
        if (!takeOff) {
          return show();
        }
        hide();
        // In Safari the press has taken the focus from the form and has given it to nobody.
        toButton();
      });
      const toButton = () => button.element.focus({ preventScroll: true });
      const panel = settingsPanel(() => hide());
      const sectionOf = (table: ModuleTable): Section => {
        const known = sections.get(table);
        if (known) {
          return known;
        }
        const part = table.name === NAME ? chartPart(TABLE_FIELDS, settings, () => ({ scheme, theme }), text) : table;
        const section = settingsSection(part, chart, () => locale);
        sections.set(table, section);
        table.settings.watch(() => takeOff && section.show());
        return section;
      };
      const drawButton = () => button.show(hasButton ? LOOK : null, { open: takeOff !== undefined });
      const draw = () => {
        drawButton();
        if (!takeOff) {
          return;
        }
        panel.speak(text);
        // First what the chart itself has, wherever this module is in the list.
        const all = [...tables].sort((a, b) => Number(b.name === NAME) - Number(a.name === NAME)).map(sectionOf);
        for (const section of all) {
          section.show();
        }
        panel.setSections(all);
      };
      const show = (focus = hasButton ? toButton : undefined) => {
        if (takeOff) {
          return;
        }
        back = focus;
        markOpen(panel.element);
        takeOff = addElement(place, panel.element);
        draw();
        panel.focus();
        for (const tell of [...told]) {
          tell();
        }
      };
      const hide = () => {
        if (!takeOff) {
          return;
        }
        const off = takeOff;
        takeOff = undefined;
        // Before the form goes: then the chart would have it.
        if (panel.hasFocus()) {
          back?.();
        }
        off();
        drawButton();
        for (const tell of [...told]) {
          tell();
        }
      };

      chart.addMenu({
        items: () =>
          hasButton
            ? {
                about: 'settings',
                items: [
                  {
                    key: 'settings',
                    label: text('Settings'),
                    icon: SLIDERS,
                    run: () => (takeOff ? panel.focus() : show()),
                  },
                ],
              }
            : null,
      });

      const setOver = () => setOptions(overOf(settings.now, settings.from, scheme, localZone()));
      watchOptions((page) => {
        ({ theme } = page);
        scheme = schemeOfColor(theme.background);
        settings.setDefaults(defaultsOf(page, scheme));
        setOver();
        draw();
      });
      settings.watch(setOver);
      watch(({ language }) => {
        ({ locale } = language);
        draw();
      });
      whole.settings.watchTables((next) => {
        tables = next;
        draw();
      });

      const own = settingsApi(chart);
      return {
        api: {
          get now() {
            return own.now;
          },
          get from() {
            return own.from;
          },
          get isOpen() {
            return takeOff !== undefined;
          },
          watch(listener) {
            const stop = own.watch(listener);
            const tell = () => {
              try {
                listener();
              } catch (error) {
                chart.reportError(error);
              }
            };
            told.add(tell);
            return () => {
              stop();
              told.delete(tell);
            };
          },
          set: own.set,
          open: (at) => takeOff || show(beforeOpen(chart, at)),
          close: hide,
        },
        cleanup() {
          takeOff = undefined;
        },
      };
    },
  };
}
