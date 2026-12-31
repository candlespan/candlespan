import { schemeOfColor } from '../controls/values.ts';
import { withChanges } from '../known-options.ts';
import type { ChartModule } from '../module-types.ts';
import { reasonOf } from '../reason-of.ts';
import type { Theme } from '../types.ts';
import { dark, light } from './ledger.ts';

type LoadTheme = () => Promise<Theme>;

export interface ThemesOptions<Name extends string> {
  /** By name. A function is called when its theme is used for the first time, once for all charts it is given to. */
  readonly available: Readonly<Record<Name, Theme | LoadTheme>>;
  /** The one to begin with. */
  readonly initial: NoInfer<Name>;
  /**
   * What the chart is painted with until that one is there: nothing else can be seen, up to the first prices or an error,
   * for at most half a second. Then it is Ledger on this background. Default: Ledger dark from the start.
   */
  readonly background?: string | undefined;
}

export interface ThemesApi<Name extends string> {
  /** The one that is painted. Null until the first one is there. */
  readonly now: Name | null;
  /**
   * The chart keeps its look until the new one is there. Rejects if the theme cannot be loaded or painted, which
   * `onError` hears too, and with an `AbortError` if there was another `use` meanwhile or the chart is gone. Then nothing
   * has changed.
   */
  use(name: Name): Promise<void>;
}

/** Milliseconds that a chart may be empty. */
const PATIENCE = 500;

/** Of this page. A load that failed is not in here, so the next one tries again. */
const loads = new WeakMap<LoadTheme, Promise<Theme>>();
const loaded = new WeakMap<LoadTheme, Theme>();

function load(start: LoadTheme): Promise<Theme> {
  const known = loads.get(start);
  if (known) {
    return known;
  }
  const loading = (async () => {
    const theme = await start();
    if (typeof theme !== 'object' || theme === null) {
      throw new TypeError('what was loaded is no theme');
    }
    loaded.set(start, theme);
    return theme;
  })();
  loads.set(start, loading);
  loading.catch(() => loads.delete(start));
  return loading;
}

const allIn = (color: string): Theme => ({
  background: color,
  grid: color,
  text: color,
  up: color,
  down: color,
  crosshair: color,
  fontFamily: dark.fontFamily,
});

function check(options: ThemesOptions<string>): void {
  const { available, initial: use = '' } = withChanges<ThemesOptions<string>>(
    'themes',
    ['available', 'initial', 'background'],
    {},
    options,
  );
  if (typeof available !== 'object' || available === null) {
    throw new TypeError('themes: "available" has to be an object');
  }
  for (const [name, theme] of Object.entries(available)) {
    if (typeof theme === 'function' || (typeof theme === 'object' && theme !== null)) {
      continue;
    }
    throw new TypeError(`themes: "${name}" has to be a theme or a function that loads one`);
  }
  checkName(available, use);
}

function checkName(available: object, name: string): void {
  if (Object.hasOwn(available, name)) {
    return;
  }
  throw new RangeError(`themes: there is no "${name}", only ${Object.keys(available).join(', ') || 'an empty list'}`);
}

/** Several looks for a chart, each loaded when it is first used. `chart.modules.themes?.use(...)` changes it. */
export function themes<const Name extends string>(
  options: ThemesOptions<Name>,
): ChartModule<'themes', ThemesApi<Name>> {
  check(options);
  const { available, initial: first, background } = options;
  return {
    name: 'themes',
    attach(chart) {
      let current: Name | null = null;
      let giveUp: ((why: string) => void) | undefined; // of the `use` that waits
      let empty = false;

      const show = () => {
        if (!empty) {
          return;
        }
        empty = false;
        chart.setTheme({ ...(schemeOfColor(background!) === 'dark' ? dark : light), background: background! });
      };

      const use = (name: Name) =>
        new Promise<void>((resolve, reject) => {
          checkName(available, name);
          giveUp?.('another theme was chosen');
          let waits = true;
          giveUp = (why) => {
            waits = false;
            reject(new DOMException(`Theme "${name}": ${why}`, 'AbortError'));
          };
          const end = () => {
            waits = false;
            giveUp = undefined;
          };
          const fail = (cause: unknown) => {
            if (!waits) {
              return;
            }
            end();
            const error = new Error(`The theme "${name}" cannot be used: ${reasonOf(cause)}`, { cause });
            show();
            chart.reportError(error);
            reject(error);
          };
          const take = (theme: Theme) => {
            if (!waits) {
              return;
            }
            try {
              chart.checkTheme(theme);
            } catch (cause) {
              return fail(cause);
            }
            end();
            // First: the page hears of the new look at once, and may ask or choose again.
            current = name;
            empty = false;
            chart.setTheme(theme);
            resolve();
          };
          const wanted = available[name] as Theme | LoadTheme;
          const here = typeof wanted === 'function' ? loaded.get(wanted) : wanted;
          if (here) {
            take(here);
          } else {
            load(wanted as LoadTheme).then(take, fail);
          }
        });

      use(first).catch(() => {}); // `onError` has heard of it
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (background !== undefined && giveUp) {
        empty = true;
        chart.setTheme(allIn(background));
        timer = setTimeout(show, PATIENCE);
        chart.watch(({ status }) => status !== 'loading' && show());
      }
      return {
        api: {
          get now() {
            return current;
          },
          use,
        },
        cleanup() {
          clearTimeout(timer);
          giveUp?.('the chart does not have it any more');
        },
      };
    },
  };
}
