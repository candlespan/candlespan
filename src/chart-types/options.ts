import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { because, isObject } from '../tell-page.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';
import { readLevel, type TypeLevel } from './level.ts';

/** What is saved. Plain JSON. */
export interface TypeChoice<Id extends string = string> {
  readonly id: Id;
  /** Only of a type with `level`, such as the baseline. */
  readonly level?: TypeLevel | undefined;
}

export interface ChartTypeLiveOptions<T extends ChartTypeDefinition = ChartTypeDefinition> {
  /**
   * What can be chosen, in the order of the menu. If the chosen one is missing from a new list, the first one is shown, and
   * the choice comes back with it.
   */
  available: readonly T[];
  /** After every change of what `now` says, whoever made it. For a button of your own, not for storing. */
  onChange?: ((choice: TypeChoice<T['id']>) => void) | undefined;
  /** A button in the row above the chart. Default `true`. With one type there is none, unless it needs a price. */
  controls?: boolean | undefined;
  /** Where the button stands: 'top', 'end' or an element of the page. Default 'end'. */
  place?: ControlPlace | undefined;
  /** Of line, area and the baseline between its two colors. Default: `theme.text`. */
  color?: string | undefined;
  /** CSS pixels, 0.5 to 10. Default 2. */
  lineWidth?: number | undefined;
}

export interface ChartTypeOptions<T extends ChartTypeDefinition = ChartTypeDefinition> extends ChartTypeLiveOptions<T> {
  /**
   * What a chart shows whose trader has never picked a type. Default: the first of `available`. One that is not available
   * is reported, and the default is shown until a list has it.
   */
  initial?: T['id'] | TypeChoice | undefined;
}

export interface CurrentOptions {
  readonly available: readonly ChartTypeDefinition[];
  readonly onChange: ((choice: TypeChoice) => void) | undefined;
  readonly controls: boolean;
  readonly place: ControlPlace;
  readonly color: string | undefined;
  readonly lineWidth: number;
}

/** `current` with `changes`. Throws before anything is taken over, because a typo that does nothing is hard to find. */
export function withOptions(current: Partial<CurrentOptions>, changes: Partial<ChartTypeLiveOptions>): CurrentOptions {
  if (!isObject(changes)) {
    throw new TypeError('chartType: options must be an object');
  }
  // Missing stays, `undefined` is the default. Not a spread, which would lose what an instance has from its class.
  const or = <Name extends keyof CurrentOptions>(name: Name) => (name in changes ? undefined : current[name]);
  const {
    available = or('available'),
    onChange = or('onChange'),
    controls = or('controls') ?? true,
    place = or('place') ?? 'end',
    color = or('color'),
    lineWidth = or('lineWidth') ?? 2,
    ...others
  } = changes;
  // Only at the start, when there are no options yet, `initial` belongs to them.
  const [unknown] = Object.keys(others).filter((name) => current.available || name !== 'initial');
  if (unknown === 'initial') {
    throw new TypeError('chartType: "initial" is what a chart starts with, and cannot be updated. Use use()');
  }
  if (unknown !== undefined) {
    throw new TypeError(`chartType: unknown option "${unknown}"`);
  }
  if (!Array.isArray(available)) {
    throw new TypeError('chartType: "available" must be a list of chart types');
  }
  if (!available.length) {
    throw new RangeError('chartType: "available" is empty');
  }
  // Such as an import that does not exist, or an id.
  const gap = available.findIndex((each) => !isObject(each));
  if (gap >= 0) {
    throw new TypeError(`chartType: "available" has no chart type at place ${gap}`);
  }
  if (onChange !== undefined && typeof onChange !== 'function') {
    throw new TypeError(`chartType: "onChange" must be a function, got ${typeof onChange}`);
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`chartType: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`chartType: ${noPlace(place)}`);
  }
  if (color !== undefined && (!color || typeof color !== 'string')) {
    throw new TypeError(
      `chartType: "color" must be a CSS color as a text, got ${color === '' ? 'an empty one' : typeof color}`,
    );
  }
  // Written so that NaN fails too.
  if (typeof lineWidth !== 'number' || !(lineWidth >= 0.5 && lineWidth <= 10)) {
    throw new RangeError(`chartType: "lineWidth" must be from 0.5 to 10, got ${lineWidth}`);
  }
  // Again for each of them, because untyped code may not have used it.
  const known: readonly ChartTypeDefinition[] = changes.available
    ? available.map((each) => defineChartType(each))
    : available;
  const twice = known.find(({ id }, i) => known.findIndex((each) => each.id === id) < i);
  if (twice) {
    throw new RangeError(`Chart type "${twice.id}" is in "available" twice`);
  }
  return { available: known, onChange, controls, place, color, lineWidth };
}

/**
 * What the setting takes: an object with an id, as it came, with the fields of a newer version. Throws for all else. It
 * does not ask what is available: that can change, and the choice stays.
 */
export function readChoice(value: unknown): TypeChoice {
  if (!isObject(value) || typeof (value as Partial<TypeChoice>).id !== 'string') {
    throw new TypeError('needs the id of a chart type');
  }
  return value as TypeChoice;
}

/** What counts until the trader picks something. `flaw`: why `initial` is not what the chart starts with. */
export function startingChoice(
  available: readonly ChartTypeDefinition[],
  initial: ChartTypeOptions['initial'],
): { readonly choice: TypeChoice; readonly flaw: Error | null } {
  const first = { id: available[0]!.id };
  try {
    if (initial === undefined) {
      return { choice: first, flaw: null };
    }
    const { id, level }: TypeChoice = typeof initial === 'string' ? { id: initial } : readChoice(initial);
    const type = available.find((each) => each.id === id);
    // It stays the choice: the chart shows it as soon as a list has it.
    const missing = () => new RangeError(`chartType: "${id}" is not available, so the chart starts with "${first.id}"`);
    const flaw = type ? null : missing();
    // A type can stop needing a price.
    if (level === undefined || (type && !type.level)) {
      return { choice: { id }, flaw };
    }
    try {
      return { choice: { id, level: readLevel(level) }, flaw };
    } catch (cause) {
      return { choice: { id }, flaw: flaw ?? because('chartType: the "level" of "initial" is not used', cause) };
    }
  } catch (cause) {
    return { choice: first, flaw: because('chartType: "initial" cannot be used', cause) };
  }
}
