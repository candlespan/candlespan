import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { because, isObject } from '../tell-page.ts';
import { isDay } from '../time/periods.ts';
import type { PriceLabels, ScaleName } from '../types.ts';

/** What is saved. Plain JSON. */
export interface ScaleChoice {
  /** Default 'linear'. */
  readonly scale?: ScaleName | undefined;
  /** What the axis writes. Default 'price'. */
  readonly labels?: PriceLabels | undefined;
  /** The day from whose start percentages and the index count, 'YYYY-MM-DD'. Default null: from the first visible bar. */
  readonly since?: string | null | undefined;
}

const OFFERED = ['logarithmic', 'percent', 'index'] as const;
type Offered = readonly (typeof OFFERED)[number][];

export interface PriceScaleLiveOptions {
  /**
   * What can be chosen besides prices on a linear scale. Default: all that this version has. A list keeps what a later
   * version adds out of your menu. What was chosen and is missing from a new list does not count until a list has it again.
   */
  available?: readonly ('logarithmic' | 'percent' | 'index')[] | undefined;
  /** After every change of what `now` says, whoever made it. For a button of your own, not for storing. Not when the chart shows something else than was chosen. */
  onChange?: ((choice: Required<ScaleChoice>) => void) | undefined;
  /** A button in the row above the chart. Default `true`. */
  controls?: boolean | undefined;
  /** Where the button stands: 'top', 'end' or an element of the page. Default 'end'. */
  place?: ControlPlace | undefined;
}

export interface PriceScaleOptions extends PriceScaleLiveOptions {
  /** What a chart shows whose trader has never chosen a scale. Default: prices on a linear one, also for each field that does not fit, which is reported. */
  initial?: ScaleChoice | undefined;
}

export interface CurrentOptions {
  readonly available: Offered;
  readonly onChange: PriceScaleLiveOptions['onChange'];
  readonly controls: boolean;
  readonly place: ControlPlace;
}

/** `current` with `changes`. Throws before anything is taken over, because a typo that does nothing is hard to find. */
export function withOptions(current: Partial<CurrentOptions>, changes: PriceScaleLiveOptions): CurrentOptions {
  if (!isObject(changes)) {
    throw new TypeError('priceScale: options must be an object');
  }
  // Missing stays, `undefined` is the default. Not a spread, which would lose what an instance has from its class.
  const or = <Name extends keyof CurrentOptions>(name: Name) => (name in changes ? undefined : current[name]);
  const {
    available = or('available') ?? OFFERED,
    onChange = or('onChange'),
    controls = or('controls') ?? true,
    place = or('place') ?? 'end',
    ...others
  } = changes;
  // Only at the start, when there are no options yet, `initial` belongs to them.
  const [unknown] = Object.keys(others).filter((name) => current.available || name !== 'initial');
  if (unknown === 'initial') {
    throw new TypeError('priceScale: "initial" is what a chart starts with, and cannot be updated. Use use()');
  }
  if (unknown !== undefined) {
    throw new TypeError(`priceScale: unknown option "${unknown}"`);
  }
  if (!Array.isArray(available)) {
    throw new TypeError('priceScale: "available" must be a list');
  }
  if (available.some((each) => !OFFERED.includes(each))) {
    throw new RangeError(
      `priceScale: "available" can only have "logarithmic", "percent" and "index", got "${available.join(', ')}"`,
    );
  }
  if (onChange !== undefined && typeof onChange !== 'function') {
    throw new TypeError(`priceScale: "onChange" must be a function, got ${typeof onChange}`);
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`priceScale: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`priceScale: ${noPlace(place)}`);
  }
  return { available: [...available], onChange, controls, place };
}

const NO_CHOICE = 'a choice must be an object, such as { scale: "logarithmic" }';

const FIELDS = {
  scale: [(value: unknown) => value === 'linear' || value === 'logarithmic', '"linear" or "logarithmic"'],
  labels: [
    (value: unknown) => value === 'price' || value === 'percent' || value === 'index',
    '"price", "percent" or "index"',
  ],
  since: [(value: unknown) => value === null || isDay(value), 'a day like "2026-03-12" from 1900 on, or null'],
} as const;

/** The fields that a choice says and that cannot be used, with the reason. */
const wrongIn = (choice: ScaleChoice) =>
  said(choice).flatMap((name) => {
    const [fits, words] = FIELDS[name];
    const value = choice[name];
    return fits(value) ? [] : [{ name, why: new RangeError(`"${name}" must be ${words}, got "${String(value)}"`) }];
  });
const said = (choice: ScaleChoice) =>
  (['scale', 'labels', 'since'] as const).filter((name) => choice[name] !== undefined);

const notOffered = ({ scale, labels }: ScaleChoice, available: Offered) =>
  OFFERED.filter((each) => (each === scale || each === labels) && !available.includes(each)).map(
    (each) => new RangeError(`priceScale: "${each}" is not in "available"`),
  );

/** What a choice changes. Throws for what nobody can choose. */
export function changesOf(choice: unknown, available: Offered): ScaleChoice {
  if (!isObject(choice)) {
    throw new TypeError(`priceScale: ${NO_CHOICE}`);
  }
  const unknown = Object.keys(choice).find((name) => !(name in FIELDS));
  if (unknown !== undefined) {
    throw new TypeError(`priceScale: unknown field "${unknown}"`);
  }
  const [wrong] = wrongIn(choice);
  if (wrong) {
    throw new RangeError(`priceScale: ${wrong.why.message}`);
  }
  const [missing] = notOffered(choice, available);
  if (missing) {
    throw missing;
  }
  return Object.fromEntries(said(choice).map((name) => [name, (choice as ScaleChoice)[name]]));
}

/**
 * What the setting takes: an object, as it came, with the fields and the words of a newer version. Throws for all else, and
 * for one in which nothing can be used.
 */
export function readChoice(value: unknown): ScaleChoice {
  if (!isObject(value) || Array.isArray(value)) {
    throw new TypeError(NO_CHOICE);
  }
  const wrong = wrongIn(value);
  if (wrong[0] && wrong.length === said(value).length) {
    throw wrong[0].why;
  }
  return value;
}

/** What counts: the default for what is missing, wrong or not on offer. */
export const normal = ({ scale, labels, since }: ScaleChoice, available: Offered): Required<ScaleChoice> => ({
  scale: scale === 'logarithmic' && available.includes(scale) ? scale : 'linear',
  labels: labels && labels !== 'price' && available.includes(labels) ? labels : 'price',
  since: isDay(since) ? since : null,
});

/** What counts until somebody chooses. `flaws`: why the chart does not start with all of `initial`. */
export function startingChoice(
  available: Offered,
  initial: PriceScaleOptions['initial'],
): { readonly choice: ScaleChoice; readonly flaws: readonly Error[] } {
  try {
    // Null: nothing was saved. As JSON, because it can be a draft of a state library, whose fields can no longer be read.
    const given: unknown =
      typeof initial === 'function' ? initial : JSON.parse(JSON.stringify(initial === undefined ? {} : initial));
    if (!isObject(given) || Array.isArray(given)) {
      throw new TypeError(NO_CHOICE);
    }
    const wrong = wrongIn(given);
    const choice: ScaleChoice = Object.fromEntries(
      Object.entries(given).filter(([name]) => !wrong.some((each) => each.name === name)),
    );
    const flaws = wrong.map(({ why }) => because('priceScale: a field of "initial" cannot be used', why));
    return { choice, flaws: [...flaws, ...notOffered(choice, available)] };
  } catch (cause) {
    return { choice: {}, flaws: [because('priceScale: "initial" cannot be used', cause)] };
  }
}
