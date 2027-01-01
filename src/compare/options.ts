import type { SymbolMatch } from '../controls/search/matches.ts';
import type { Surface } from '../controls/surface.ts';
import { isObject } from '../tell-page.ts';
import type { Datafeed } from '../types.ts';

/** What is saved. Plain JSON. */
export interface ComparedSymbol<Feed extends string = string> {
  /** Goes to `resolveSymbol` of its datafeed. */
  readonly symbol: string;
  /** Tells it from the others, for ever. One without a key gets it from its place in the list. */
  readonly key?: string | undefined;
  /** Its name in `datafeeds`. Missing on a page without them, and in a saved entry that a page with them keeps and cannot load. */
  readonly datafeed?: Feed | undefined;
  /** 'main', the default: in percent or as an index, over the main symbol. 'own': its real prices in a pane below. */
  readonly pane?: 'main' | 'own' | undefined;
  /** Default: the first free one of `colors`. `onChange` gives it in any case, so a symbol keeps its color. */
  readonly color?: string | undefined;
  /** Not drawn, but still in the list and in the legend. The scale does not count it. */
  readonly hidden?: boolean | undefined;
}

export interface ComparedItem<Feed extends string = string> extends ComparedSymbol<Feed> {
  /** Stays the same when pane or color change, also in what is stored. */
  readonly key: string;
  /** False: this page cannot load it, for example because it does not know the datafeed. It is kept, and its row says so. */
  readonly canLoad: boolean;
}

/**
 * A match of `SymbolSearch` fits too, on a page without `datafeeds`. On one with them a match without `datafeed` is reported
 * and left out, whatever object the chart has at the moment. `symbolSearch` does not read `datafeed`.
 */
export interface CompareMatch<Feed extends string = string> extends SymbolMatch {
  datafeed?: Feed | undefined;
}

export interface CompareLiveOptions<Feed extends string = string> {
  /** For the field. The one of `symbolSearch` fits. Without it there is no field. */
  search?: ((text: string, signal: AbortSignal) => Promise<readonly CompareMatch<NoInfer<Feed>>[]>) | undefined;
  /**
   * The datafeeds of a page that has several, that of the chart too, under the names that matches, saved lists and `add` use.
   * Another object under a name loads the symbols of that name again. A name that goes leaves its symbols as they are.
   * A page with one datafeed leaves it out. An empty object counts as none.
   */
  datafeeds?: { readonly [Name in Feed]: Datafeed } | undefined;
  /** How many can be added, 1 to 20. Each one is a history and a subscription more. Those that are there stay. Default 5. */
  max?: number | undefined;
  /** Given out in this order, and again from the start when all are used. A color that cannot be seen on the background is mixed with the text color. */
  colors?: readonly string[] | undefined;
  /**
   * After every change, whoever made it, also an opened layout. Not at the start. For a list of your own: to store what a
   * trader has set, the chart has `onSave`.
   */
  onChange?: ((symbols: ComparedSymbol[]) => void) | undefined;
  /** The field, and the buttons in the rows. Default `true`. */
  controls?: boolean | undefined;
  /** False: a symbol has a row only while something is wrong or missing. Default `true`. */
  legend?: boolean | undefined;
}

export interface CompareOptions<Feed extends string = string> extends CompareLiveOptions<Feed> {
  /**
   * What a trader has who has never changed the list. Default: none. An entry that this page cannot load is reported and
   * kept as it was: an unknown datafeed, none on a page with `datafeeds`, or one above `max`. One without a `symbol` is left out.
   */
  initial?: readonly ComparedSymbol[] | undefined;
}

/**
 * `open()` shows the field that adds one, also with `controls: false`. Without `search` nothing opens.
 * With `in out`, because a chart fits only where the same datafeeds are expected.
 */
export interface CompareApi<in out Feed extends string = string> extends Surface {
  readonly active: readonly ComparedItem<Feed>[];
  /**
   * Without `datafeed` it is that of the chart, and on a page with `datafeeds` it gets the name of it. While the chart has an
   * object that is not among them, that is the last name that its datafeed had. Throws if there was none, and above `max`. The
   * same symbol of the same datafeed in the same pane is there once: then it returns that one.
   */
  add(symbol: Omit<ComparedSymbol<Feed>, 'key' | 'hidden'>): ComparedItem<Feed>;
  /** What is missing or `undefined` stays as it is. */
  change(item: ComparedItem<Feed>, changes: Pick<ComparedSymbol, 'pane' | 'color' | 'hidden'>): void;
  /** Does nothing for one that is not there any more. */
  remove(item: ComparedItem<Feed>): void;
  update(options: CompareLiveOptions<Feed>): void;
}

/** Every value is there. */
export interface Settings {
  readonly search: CompareLiveOptions['search'];
  readonly datafeeds: Readonly<Record<string, Datafeed>>;
  readonly max: number;
  readonly colors: readonly string[];
  readonly onChange: CompareLiveOptions['onChange'];
  readonly controls: boolean;
  readonly legend: boolean;
}

export const COLORS: Settings['colors'] = Object.freeze(['#0891a8', '#a8456f', '#999900', '#bb8877', '#8f5a3c']);

const isDatafeed = (value: unknown) =>
  isObject(value) &&
  ['resolveSymbol', 'getBars', 'subscribeBars'].every(
    (name) => typeof (value as Record<string, unknown>)[name] === 'function',
  );

/** `current` with `changes`. Throws before anything is taken over, because a typo that does nothing is hard to find. */
export function withOptions(current: Partial<Settings>, changes: CompareLiveOptions): Settings {
  if (!isObject(changes)) {
    throw new TypeError('compare: options must be an object');
  }
  // Missing stays, `undefined` is the default. Not a spread, which would lose what an instance has from its class.
  const or = <Name extends keyof Settings>(name: Name) => (name in changes ? undefined : current[name]);
  const {
    search = or('search'),
    datafeeds = or('datafeeds') ?? {},
    max = or('max') ?? 5,
    colors = or('colors') ?? COLORS,
    onChange = or('onChange'),
    controls = or('controls') ?? true,
    legend = or('legend') ?? true,
    ...others
  } = changes;
  // Only at the start, when there are no options yet, `initial` belongs to them.
  const [unknown] = Object.keys(others).filter((name) => current.max || name !== 'initial');
  if (unknown === 'initial') {
    throw new TypeError(
      'compare: "initial" is what a chart starts with, and cannot be updated. Use add, change and remove',
    );
  }
  if (unknown !== undefined) {
    throw new TypeError(`compare: unknown option "${unknown}"`);
  }
  for (const [name, value] of Object.entries({ search, onChange })) {
    if (value !== undefined && typeof value !== 'function') {
      throw new TypeError(`compare: "${name}" must be a function, got ${typeof value}`);
    }
  }
  if (!isObject(datafeeds)) {
    throw new TypeError('compare: "datafeeds" must be an object with a datafeed under each name');
  }
  const wrong = Object.entries(datafeeds).find(([, each]) => !isDatafeed(each));
  if (wrong) {
    throw new TypeError(`compare: "datafeeds" has no datafeed under the name "${wrong[0]}"`);
  }
  if (!Number.isInteger(max) || max < 1 || max > 20) {
    throw new RangeError(`compare: "max" must be a whole number from 1 to 20, got ${max}`);
  }
  if (!Array.isArray(colors) || !colors.length || !colors.every((each) => typeof each === 'string')) {
    throw new TypeError('compare: "colors" must be a list of CSS colors, with at least one');
  }
  for (const [name, value] of Object.entries({ controls, legend })) {
    if (typeof value !== 'boolean') {
      throw new TypeError(`compare: "${name}" must be a boolean, got ${typeof value}`);
    }
  }
  return { search, datafeeds: { ...datafeeds }, max, colors: [...colors], onChange, controls, legend };
}
