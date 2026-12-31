import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { isObject } from '../tell-page.ts';
import type { InputsOf, ShownIndicator } from './api.ts';
import { defineIndicator, type Indicator, type IndicatorDefinition, type InputValues } from './define.ts';
import type { LaterIndicator } from './later.ts';
import type { IndicatorSets } from './sets/types.ts';
import { checkPrefixes, isSource, type IndicatorSource } from './source.ts';

/** Calculated by the chart, or somewhere else and later. */
export type AnyIndicator = Indicator | LaterIndicator;

/** What can stand in `available`: an indicator, or a list of them that arrives later. */
export type Available = AnyIndicator | IndicatorSource;

/** Read from its indicators, because `infer` finds only `string` in an interface that adds to the state. */
type IdIn<S extends IndicatorSource> = S['state']['groups'][number]['indicators'][number]['id'];

/** For the types of the API a source counts as one indicator with any inputs. */
export type Offered<A extends Available> = A extends IndicatorSource
  ? IndicatorDefinition<IdIn<A>>
  : A extends IndicatorDefinition
    ? A
    : never;

/** An indicator on a chart, as plain data that can be stored as JSON. */
export interface ActiveIndicator {
  id: string;
  /** Tells it from the others, for ever. One without a key gets it from its place in the list. */
  key?: string | undefined;
  /** What is missing takes its default. */
  inputs?: InputValues | undefined;
  /** Not drawn, but still in the list and in the legend. */
  hidden?: boolean | undefined;
  /** Only of one from a list that arrives later, for its row while the list is on its way. Its `inputs` have only what was set. */
  name?: string | undefined;
}

/** The same for `initial`, which knows what is in `available`: a wrong id or input does not compile. */
export type StartIndicator<I extends IndicatorDefinition = IndicatorDefinition> = I extends IndicatorDefinition
  ? {
      readonly id: I['id'];
      readonly key?: string | undefined;
      readonly inputs?: Partial<InputsOf<I>> | undefined;
      readonly hidden?: boolean | undefined;
      readonly name?: string | undefined;
    }
  : never;

/** What can be changed while a chart is running. */
export interface IndicatorsLiveOptions<A extends Available = Available> {
  /**
   * What can be added. Those on the chart stay as they are, but one of an `IndicatorSource` only as long as its source is here.
   * Saved ones that were not available are tried again.
   */
  available: readonly A[];
  /**
   * Called after every change, whoever made it, also an opened layout. Not at the start. For a list of your own: to store
   * what a trader has set, the chart has `onSave`.
   */
  onChange?: ((active: readonly ShownIndicator<Offered<A>>[]) => void) | undefined;
  /** Whether traders can add, configure and remove indicators on the chart. Default `true`. */
  controls?: boolean | undefined;
  /**
   * Those of `available` that this customer does not have, by id, each with the reason: 'Not for your account'. The menu shows them
   * with a lock, and nobody can add one. One that is saved keeps its place, and its row says the reason.
   */
  denied?: { readonly [Id in Offered<A>['id']]?: string | undefined } | undefined;
  /** Called when a trader picks a denied one in the menu, for example to explain it. Without it nothing can be pressed there. */
  onDenied?: ((id: Offered<A>['id']) => void) | undefined;
  /** Where the button of the menu stands: 'top', 'end' or an element of the page. Default 'end'. */
  place?: ControlPlace | undefined;
  /** Whether each has a row with its values. One that fails always has one. Default `true`. */
  legend?: boolean | undefined;
}

export interface IndicatorsOptions<
  A extends Available = Available,
  S extends IndicatorSets | undefined = IndicatorSets | undefined,
> extends IndicatorsLiveOptions<A> {
  /** What a trader has who has never changed the list. Default: none. Copied once, by `indicators()`. */
  initial?: readonly StartIndicator<Offered<A>>[] | undefined;
  /** `indicatorSets(…)` of `@candlespan/indicators/sets`: whole lists by name, of yours and of the trader. */
  sets?: S;
}

/** Without the lists that arrive later. */
export const singlesOf = (available: readonly Available[]) =>
  available.filter((each): each is AnyIndicator => !isSource(each));

/** `current` with `changes`. Throws before anything is taken over, because a typo that does nothing is hard to find. */
export function withOptions(current: Partial<IndicatorsLiveOptions>, changes: Partial<IndicatorsLiveOptions>) {
  if (!isObject(changes)) {
    throw new TypeError('indicators: options must be an object');
  }
  // Missing stays, `undefined` is the default. Not a spread, which would lose what an instance has from its class.
  const or = <Name extends keyof IndicatorsLiveOptions>(name: Name) => (name in changes ? undefined : current[name]);
  const {
    available = or('available'),
    onChange = or('onChange'),
    controls = or('controls') ?? true,
    denied,
    onDenied = or('onDenied'),
    place = or('place') ?? 'end',
    legend = or('legend') ?? true,
    ...others
  } = changes;
  // Only at the start, when there are no options yet, `initial` belongs to them.
  const atStart = ['initial', 'sets'];
  const [unknown] = Object.keys(others).filter((name) => current.available || !atStart.includes(name));
  if (unknown !== undefined && atStart.includes(unknown)) {
    throw new TypeError(
      `indicators: "${unknown}" is what a chart starts with, and cannot be updated. Use add, change and remove`,
    );
  }
  if (unknown !== undefined) {
    throw new TypeError(`indicators: unknown option "${unknown}"`);
  }
  if (!Array.isArray(available)) {
    throw new TypeError('indicators: "available" must be a list of indicators');
  }
  // Such as an import that does not exist, or an id.
  const gap = available.findIndex((each) => !isObject(each));
  if (gap >= 0) {
    throw new TypeError(`indicators: "available" has no indicator at place ${gap}`);
  }
  for (const [name, value] of Object.entries({ onChange, onDenied })) {
    if (value !== undefined && typeof value !== 'function') {
      throw new TypeError(`indicators: "${name}" must be a function, got ${typeof value}`);
    }
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`indicators: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`indicators: ${noPlace(place)}`);
  }
  if (typeof legend !== 'boolean') {
    throw new TypeError(`indicators: "legend" must be a boolean, got ${typeof legend}`);
  }
  // Again for each of them, because untyped code may not have used it.
  const known: readonly Available[] = changes.available
    ? available.map((each) => (isSource(each) ? each : defineIndicator(each as Indicator)))
    : available;
  const ids = singlesOf(known);
  const twice = ids.find(({ id }, i) => ids.findIndex((each) => each.id === id) < i);
  if (twice) {
    throw new RangeError(`Indicator "${twice.id}" is in "available" twice`);
  }
  checkPrefixes(known);
  return {
    available: known,
    onChange,
    controls,
    denied: denied !== undefined ? checkedDenied(denied, known) : ((or('denied') as Denied | undefined) ?? NONE),
    onDenied,
    place,
    legend,
  };
}

/** The reason for each id that this customer does not have. Without a prototype, because an id can be any word. */
export type Denied = Readonly<Record<string, string>>;

export const NONE: Denied = Object.freeze(Object.create(null));

/** A copy without those that are `undefined`. An id that nothing has would lock nothing, and nobody would see it. */
function checkedDenied(denied: Readonly<Record<string, string | undefined>>, available: readonly Available[]): Denied {
  if (!isObject(denied)) {
    throw new TypeError('indicators: "denied" must be an object with a reason for each id');
  }
  const reasons = Object.entries(denied).filter((each): each is [string, string] => each[1] !== undefined);
  for (const [id, reason] of reasons) {
    if (!available.some((each) => (isSource(each) ? id.startsWith(each.prefix) : each.id === id))) {
      throw new RangeError(`indicators: "denied" has the unknown id "${id}"`);
    }
    if (typeof reason !== 'string' || !reason) {
      throw new TypeError(`indicators: "denied" needs a reason for "${id}"`);
    }
  }
  return Object.assign(Object.create(null), Object.fromEntries(reasons)) as Denied;
}
