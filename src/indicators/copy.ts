// The parts that a definition of either kind shares: a frozen copy of its data, and its functions about inputs.
import type { IndicatorDefinition, InputDefinition } from '../definition.ts';
import type { Indicator, Rules } from './define.ts';
import type { LaterIndicator } from './later.ts';

/** With its options, which a page could change behind it. */
const freezeInput = (input: InputDefinition): InputDefinition =>
  Object.freeze(
    input.type === 'choice'
      ? {
          ...input,
          options: Object.freeze([...input.options]),
          ...(input.labels && { labels: Object.freeze({ ...input.labels }) }),
        }
      : { ...input },
  );

const freezeEach = <T extends object>(record: Readonly<Record<string, T>>) =>
  Object.freeze(Object.fromEntries(Object.entries(record).map(([key, value]) => [key, Object.freeze({ ...value })])));

/** Its parts are frozen. By name, because a spread leaves out what an instance has from its class. */
export function copyOfDefinition(definition: IndicatorDefinition & Rules): IndicatorDefinition & Rules {
  const {
    id,
    name,
    description,
    keywords,
    icon,
    group,
    inputs,
    pane,
    range,
    levels,
    decimals,
    plots,
    fills,
    validate,
    read,
  } = definition;
  return {
    id,
    name,
    description,
    keywords: keywords && Object.freeze([...keywords]),
    icon,
    group,
    inputs: Object.freeze(Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, freezeInput(input)]))),
    pane,
    range: range && Object.freeze({ ...range }),
    levels: levels && Object.freeze([...levels]),
    decimals,
    plots: freezeEach(plots),
    fills:
      fills &&
      Object.freeze(
        fills.map((fill) => Object.freeze({ ...fill, between: Object.freeze([...fill.between] as const) })),
      ),
    // Bound, because it may be an instance of a class.
    ...(validate && { validate: validate.bind(definition) }),
    ...(read && { read: read.bind(definition) }),
  };
}

/** Every field of either kind. A record, so that one more in the types has to be here too. */
const FIELDS: Readonly<Record<keyof Indicator | keyof LaterIndicator, true>> = {
  ...{
    id: true,
    name: true,
    description: true,
    keywords: true,
    icon: true,
    group: true,
    inputs: true,
    pane: true,
    range: true,
    levels: true,
  },
  ...{
    decimals: true,
    plots: true,
    fills: true,
    validate: true,
    read: true,
    warmup: true,
    calculate: true,
    credit: true,
    runs: true,
    lag: true,
    run: true,
  },
};

/** What is wrong with the names of its fields, and with its functions about inputs. */
export function flawOfFields(definition: Indicator | LaterIndicator): string | null {
  // A typo would do nothing, and nobody would find it. An instance of a class can have fields of its own.
  const isPlain = [Object.prototype, null].includes(Object.getPrototypeOf(definition));
  const unknown = isPlain && Object.keys(definition).find((name) => !Object.hasOwn(FIELDS, name));
  if (typeof unknown === 'string') return `has the unknown field "${unknown}"`;
  const { validate, read }: Rules = definition;
  for (const [name, rule] of [
    ['validate', validate],
    ['read', read],
  ] as const) {
    if (rule !== undefined && typeof rule !== 'function') return `has a "${name}" that is no function`;
  }
  return null;
}
