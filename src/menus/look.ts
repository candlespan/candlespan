import { paintedHex, type ReadColor } from '../controls/contrast.ts';
import type { ModuleSettings, OptionsOver } from '../module-types.ts';
import type { Theme } from '../types.ts';

/** What a trader can set in the chart itself. */
export interface ChartLook {
  /** '#rrggbb'. A pair for dark and one for light themes, because one that is clear on black is not on white. */
  upOnDark: string;
  downOnDark: string;
  upOnLight: string;
  downOnLight: string;
  grid: boolean;
  /** Prices of the bar and values of the modules. The name, the interval and the background stay as the page has them. */
  legend: boolean;
  /** 'exchange', 'local' for the clock of this computer, or an IANA name such as 'UTC'. */
  timezone: string;
}

/** Those of our two themes, until the page has shown one. */
export const START = {
  upOnDark: '#75bbff',
  downOnDark: '#f9b851',
  upOnLight: '#175bb6',
  downOnLight: '#995300',
} as const;

export type Scheme = 'dark' | 'light';

export const PAIRS = { dark: ['upOnDark', 'downOnDark'], light: ['upOnLight', 'downOnLight'] } as const;

/** What counts until the trader sets something: that of the page. Of the colors only the pair for this theme. */
export function defaultsOf(
  page: OptionsOver & { readonly theme: Theme },
  scheme: Scheme,
  read?: ReadColor,
): Partial<ChartLook> {
  const { theme, grid, prices, modules, timezone = 'exchange' } = page;
  const [up, down] = PAIRS[scheme];
  return {
    [up]: paintedHex(theme.up, theme, read),
    [down]: paintedHex(theme.down, theme, read),
    grid,
    legend: prices || modules,
    timezone,
  };
}

/**
 * What lies over the page: only what the trader has set, and only the pair for `scheme`. Null for nothing. `local` is the
 * zone of this computer.
 */
export function overOf(
  now: ChartLook,
  from: ModuleSettings<ChartLook>['from'],
  scheme: Scheme,
  local: string | undefined,
): OptionsOver | null {
  const own = <Key extends keyof ChartLook>(key: Key) => (from[key] === 'page' ? undefined : now[key]);
  const [up, down] = PAIRS[scheme];
  const [legend, zone] = [own('legend'), own('timezone')];
  const over = {
    up: own(up),
    down: own(down),
    grid: own('grid'),
    prices: legend,
    modules: legend,
    timezone: zone === 'local' ? local : zone,
  };
  return Object.values(over).every((value) => value === undefined) ? null : over;
}

/** 'exchange', 'local' or a name that `Intl` knows. Throws for all else. */
export function readZone(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('needs the name of a time zone');
  }
  if (value !== 'exchange' && value !== 'local') {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
  }
  return value;
}
