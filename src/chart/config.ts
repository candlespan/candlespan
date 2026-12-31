import type { ChartOptions, Theme } from '../types.ts';

/** The groups of options that say how a chart looks and what it reacts to. */
type Group =
  | 'candles'
  | 'grid'
  | 'crosshair'
  | 'lastPrice'
  | 'legend'
  | 'priceAxis'
  | 'timeAxis'
  | 'view'
  | 'input'
  | 'panes';

/** Only a format can be missing: what the chart writes without one depends on the symbol and the language. */
type Filled<T> = T extends object ? Required<Omit<T, 'format'>> & Pick<T, Extract<keyof T, 'format'>> : T;

/** What a chart reads instead of its options: every value is there, and a part that is off is `false`. */
export type ChartConfig = { readonly [G in Group]: Readonly<Filled<NonNullable<ChartOptions[G]>>> };

/** The default of a switch, that of a number with the smallest and the largest one that is allowed and `false` if it can be off, or a choice. */
type Rule = boolean | readonly [normal: number, min: number, max: number, off?: false] | 'function' | Choice;
/** The first one is the default. */
interface Choice {
  readonly oneOf: readonly (string | false)[];
}
type Rules<T> = { readonly [K in keyof T]-?: Rule };

const BAR_WIDTHS = [0.01, 10_000] as const;

const RULES = {
  candles: { width: [0.7, 0.1, 1], wicks: true, hollow: true },
  grid: { vertical: false, horizontal: true },
  crosshair: { vertical: true, horizontal: true, labels: true },
  lastPrice: { line: { oneOf: ['short', 'full', false] }, color: { oneOf: ['text', 'direction'] }, label: true },
  legend: { symbol: true, time: true, prices: true, modules: true, background: [0, 0, 1] },
  priceAxis: { margin: [0.1, 0, 1], minWidth: [56, 0, 10_000], format: 'function' },
  timeAxis: { format: 'function' },
  view: {
    barWidth: [8, ...BAR_WIDTHS],
    minBarWidth: [0.5, ...BAR_WIDTHS],
    maxBarWidth: [100, ...BAR_WIDTHS],
    maxBars: [50_000, 1000, Infinity, false],
    rightBars: [5, 0, 10_000],
  },
  input: { drag: true, wheel: true, pinch: true, keyboard: true, priceAxis: true },
  // The prices always keep a tenth of the chart.
  panes: { height: [0.2, 0.01, 0.9], maxHeight: [0.5, 0.01, 0.9] },
} as const satisfies { [G in Group]: Rules<Exclude<NonNullable<ChartOptions[G]>, false>> };

/** One that hides nothing. */
export const { crosshair: CROSSHAIR } = RULES;

export const configGroups = Object.keys(RULES) as readonly Group[];

/** Without them there is no chart. */
const ALWAYS_ON: readonly string[] = ['candles', 'view', 'panes'] satisfies Group[];

/** For messages, and to tell a plain object from a list, a map or a date, whose values would silently not count. */
const kindOf = (value: unknown) => Object.prototype.toString.call(value).slice(8, -1).toLowerCase();

function resolveChoice(name: string, { oneOf }: Choice, given: unknown): unknown {
  if (given === undefined) {
    return oneOf[0];
  }
  if (oneOf.some((value) => value === given)) {
    return given;
  }
  const wanted = oneOf.map((value) => JSON.stringify(value)).join(' or ');
  throw new TypeError(
    `"${name}" has to be ${wanted}, got ${typeof given === 'string' ? JSON.stringify(given) : String(given)}`,
  );
}

function resolveValue(name: string, rule: Rule, given: unknown): unknown {
  if (typeof rule === 'object' && 'oneOf' in rule) {
    return resolveChoice(name, rule, given);
  }
  if (given === false && typeof rule === 'object' && rule[3] === false) {
    return false;
  }
  if (given === undefined) {
    return typeof rule === 'boolean' ? rule : rule === 'function' ? undefined : rule[0];
  }
  const [type, wanted] =
    typeof rule === 'boolean'
      ? ['boolean', 'true or false']
      : rule === 'function'
        ? ['function', 'a function']
        : ['number', 'a number'];
  if (typeof given !== type) {
    throw new TypeError(`"${name}" has to be ${wanted}, got ${kindOf(given)}`);
  }
  if (typeof given === 'number') {
    checkRange(name, given, rule as readonly number[]);
  }
  return given;
}

function checkRange(name: string, value: number, [, min, max]: readonly number[]): void {
  // Written so that NaN is out too.
  if (!(value >= min! && value <= max!)) {
    throw new RangeError(`"${name}" has to be from ${min} to ${max}, got ${value}`);
  }
}

function resolveGroup(group: Group, given: unknown): unknown {
  const canBeOff = !ALWAYS_ON.includes(group);
  if (given === false && canBeOff) {
    return false;
  }
  if (given !== undefined && kindOf(given) !== 'object') {
    throw new TypeError(`"${group}" has to be ${canBeOff ? 'false or ' : ''}an object, got ${kindOf(given)}`);
  }
  // Not a copy: that would lose what the object has from its class.
  const values = (given ?? {}) as Record<string, unknown>;
  const rules: Record<string, Rule> = RULES[group];
  // A typo that does nothing is hard to find.
  const unknown = Object.keys(values).find((name) => !Object.hasOwn(rules, name));
  if (unknown !== undefined) {
    throw new TypeError(`Unknown option "${group}.${unknown}"`);
  }
  return Object.fromEntries(
    Object.entries(rules).map(([name, rule]) => [name, resolveValue(`${group}.${name}`, rule, values[name])]),
  );
}

/**
 * Fills in the defaults, in a copy that the page cannot change. Throws for what no chart can have.
 * A default `barWidth` can be outside of the limits. It stays as it is, because one that moves with a limit would look
 * as if the page had asked for another zoom.
 */
export function resolveConfig(options: Partial<ChartOptions>): ChartConfig {
  const config = Object.fromEntries(
    configGroups.map((group) => [group, resolveGroup(group, options[group])]),
  ) as unknown as ChartConfig;
  const { barWidth, minBarWidth, maxBarWidth } = config.view;
  if (minBarWidth > maxBarWidth) {
    throw new RangeError(
      `"view.minBarWidth" must not be above "view.maxBarWidth", got ${minBarWidth} and ${maxBarWidth}`,
    );
  }
  if (options.view?.barWidth !== undefined) {
    checkRange('view.barWidth', barWidth, [barWidth, minBarWidth, maxBarWidth]);
  }
  return config;
}

/** The groups that a theme can have defaults for. */
const LOOK = ['candles', 'grid', 'lastPrice'] as const satisfies Group[];
type Look = NonNullable<Theme['defaults']>;

/** What the page has set of them, in a copy, for `resolveLook`. Only the groups that `options` has. */
export function givenLook(options: Partial<ChartOptions>): Look {
  const copy = (group: (typeof LOOK)[number]) => {
    const values = options[group] as false | Record<string, unknown> | undefined;
    if (!values) {
      return values;
    }
    return Object.fromEntries(
      Object.keys(RULES[group]).flatMap((name) => (values[name] === undefined ? [] : [[name, values[name]]])),
    );
  };
  return Object.fromEntries(LOOK.filter((group) => group in options).map((group) => [group, copy(group)]));
}

/** Each value from the page, else from the theme, else the usual one. Throws for what no chart can have. */
export function resolveLook(given: Look, defaults: Look = {}): Pick<ChartConfig, (typeof LOOK)[number]> {
  const layered = (group: (typeof LOOK)[number]) => {
    const [own, usual] = [given[group], defaults[group]];
    if (own === undefined) {
      return usual;
    }
    return own && usual ? { ...usual, ...own } : own;
  };
  return Object.fromEntries(LOOK.map((group) => [group, resolveGroup(group, layered(group))])) as unknown as ReturnType<
    typeof resolveLook
  >;
}

/** Whether a trader can put a range of prices by hand back. */
export const canScale = ({ priceAxis, input }: Pick<ChartConfig, 'priceAxis' | 'input'>): boolean =>
  !!priceAxis && !!input && !!input.priceAxis;

/** The room above and below the prices. A chart without an axis has the usual one. */
export function priceMargin({ priceAxis }: Pick<ChartConfig, 'priceAxis'>): number {
  return priceAxis ? priceAxis.margin : RULES.priceAxis.margin[0];
}

/** How much of the width the legend leaves to the axis, whose width is Infinity before the first frame. */
export function legendInset({ priceAxis }: Pick<ChartConfig, 'priceAxis'>, axisWidth: number): number {
  if (!priceAxis) {
    return 0;
  }
  return axisWidth === Infinity ? Math.max(priceAxis.minWidth, RULES.priceAxis.minWidth[0]) : axisWidth;
}

/** Below this height of the chart, in CSS pixels, the candles need all of it. */
const LEAST_HEIGHT = 220;
/** Between the lowest line of the legend and the highest price. */
const LEGEND_GAP = 4;

/**
 * How much of the main pane the prices leave free for its legend, as a share of the height. 0 if the usual margin is
 * enough. At most half of it: that is a chart of rows then, and no longer one of prices.
 */
export function legendShare(
  config: Pick<ChartConfig, 'priceAxis'>,
  chart: number,
  pane: number,
  legend: number,
): number {
  const margin = priceMargin(config);
  const share = (legend + LEGEND_GAP) / pane;
  return !legend || chart < LEAST_HEIGHT || share <= margin / (1 + 2 * margin) ? 0 : Math.min(0.5, share);
}
