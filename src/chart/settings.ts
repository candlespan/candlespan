import { checkModules } from '../host/entries.ts';
import { parseInterval } from '../interval.ts';
import { isObject } from '../tell-page.ts';
import type { ChartOptions, Datafeed } from '../types.ts';
import { configGroups, resolveConfig, type ChartConfig } from './config.ts';
import { same } from './state-store.ts';

const required = ['symbol', 'interval', 'datafeed'] as const;
const known: readonly string[] = [
  ...required,
  'timezone',
  'modules',
  'fixed',
  'saved',
  'barWidth',
  'onError',
  'onChange',
  'onSave',
  'onReadout',
  ...configGroups,
];
/** Options in other libraries, and modules here. */
const asModules = ['theme', 'themes', 'language', 'locale', 'volume', 'indicators'];

/** The options of a chart with its whole configuration in them. */
export type Settings = Omit<ChartOptions, keyof ChartConfig> & ChartConfig;

function isDatafeed(value: unknown): boolean {
  const { resolveSymbol, getBars, subscribeBars } = (value ?? {}) as Partial<Datafeed>;
  return [resolveSymbol, getBars, subscribeBars].every((each) => typeof each === 'function');
}

/** Throws unless a chart can be made of these options. */
export function checkRequired(
  options: Partial<ChartOptions>,
  keys: readonly (typeof required)[number][] = required,
): void {
  for (const key of keys) {
    const value: unknown = options[key];
    if (value === undefined) {
      throw new TypeError(`"${key}" cannot be undefined`);
    }
    if (key === 'datafeed') {
      if (!isDatafeed(value)) {
        throw new TypeError('"datafeed" has to be an object with resolveSymbol, getBars and subscribeBars');
      }
      const { onReady, unsubscribeBars } = value as Record<string, unknown>;
      if (typeof onReady === 'function' && typeof unsubscribeBars === 'function') {
        const wrapped = 'fromTradingViewDatafeed(datafeed) from @candlespan/tradingview';
        throw new TypeError(`"datafeed" is one for the TradingView library: pass ${wrapped}`);
      }
    } else if (typeof value !== 'string' || !value) {
      throw new TypeError(`"${key}" has to be a text that is not empty`);
    }
  }
}

/**
 * Throws for what is no object, for a name that no chart knows, for a bad symbol, interval or datafeed, for a bad
 * timezone, before it could fail on every frame, for a bad list of modules or names, for a callback that is no function and a
 * bad configuration.
 */
export function checkOptions(options: Partial<ChartOptions>): void {
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('The options have to be an object');
  }
  // A typo that does nothing is hard to find.
  const unknown = Object.keys(options).find((name) => !known.includes(name));
  if (unknown !== undefined) {
    const hint = asModules.includes(unknown)
      ? ': themes, languages, volume and indicators are modules and go into "modules"'
      : '';
    throw new TypeError(`Unknown option "${unknown}"${hint}`);
  }
  checkRequired(
    options,
    required.filter((key) => key in options),
  );
  if (options.interval !== undefined) {
    parseInterval(options.interval);
  }
  if (options.timezone !== undefined) {
    new Intl.DateTimeFormat('en-US', { timeZone: options.timezone });
  }
  if (options.modules !== undefined) {
    checkModules(options.modules);
  }
  const { fixed } = options;
  if (fixed !== undefined && !(Array.isArray(fixed) && fixed.every((name) => typeof name === 'string'))) {
    throw new TypeError('"fixed" has to be a list of names such as "volume.height"');
  }
  for (const name of ['onError', 'onChange', 'onSave', 'onReadout'] as const) {
    if (options[name] !== undefined && typeof options[name] !== 'function') {
      throw new TypeError(`"${name}" has to be a function`);
    }
  }
  resolveConfig(options);
}

export function settingsOf(options: ChartOptions): Settings {
  return { ...options, ...resolveConfig(options) };
}

/**
 * `current` with `changes` applied. A value identical to the current one is no change. The configuration and `fixed` are
 * compared by content instead, because a page may write them inline and pass a new object every time.
 */
export function applyChanges(
  current: Settings,
  changes: Partial<ChartOptions>,
): { options: Settings; changed: ReadonlySet<keyof ChartOptions> } {
  for (const [name, instead] of [
    ['saved', 'Call chart.open()'],
    ['barWidth', 'Set "view.barWidth"'],
  ] as const) {
    if (isObject(changes) && name in changes) {
      throw new TypeError(`"${name}" counts only at the start. ${instead}`);
    }
  }
  checkOptions(changes);
  const config: Partial<Record<string, unknown>> = resolveConfig(changes);
  const entries = (Object.keys(changes) as (keyof ChartOptions)[])
    .map((key) => [key, key in config ? config[key] : changes[key]] as const)
    .filter(([key, value]) => !(key in config || key === 'fixed' ? same(value, current[key]) : value === current[key]));
  const options: Record<string, unknown> = { ...current };
  for (const [key, value] of entries) {
    if (value === undefined) {
      delete options[key];
    } else {
      options[key] = value;
    }
  }
  return { options: options as unknown as Settings, changed: new Set(entries.map(([key]) => key)) };
}
