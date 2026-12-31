// What describes an indicator, and what is wrong with a description. For the indicators, and for what brings some.
import { reasonAgainst, type Field, type PriceName } from './controls/inputs.ts';
import type { ModuleChart } from './module-types.ts';
import { isObject } from './tell-page.ts';

/** A setting of an indicator that a trader can change. */
export type InputDefinition = Extract<Field, { type: 'integer' | 'number' | 'color' | 'switch' | 'choice' | 'source' }>;
type NumberInput = Extract<InputDefinition, { type: 'integer' | 'number' }>;
export type InputDefinitions = Readonly<Record<string, InputDefinition>>;

export type InputValue = number | string | boolean;
export type InputValues = Record<string, InputValue>;
type ValueOf<I extends InputDefinition> = I extends { type: 'integer' | 'number' }
  ? number
  : I extends { type: 'switch' }
    ? boolean
    : I extends { type: 'choice'; options: readonly (infer Option)[] }
      ? Option
      : I extends { type: 'source' }
        ? PriceName
        : string;
export type InputValuesOf<D extends InputDefinitions> = { readonly [Name in keyof D]: ValueOf<D[Name]> };

/** Draws each value so many bars away from its bar: 1 to 500, or the name of an integer input that stays in there. */
interface Shifted<Input extends string> {
  /** Later. Right of the last bar too. */
  readonly ahead?: number | Input | undefined;
  /** Earlier. */
  readonly back?: number | Input | undefined;
}

/** What makes no room for itself on the axis. */
interface Scaled {
  /** Whether the axis reaches to all its values. Default true. With false one far from the prices is seen once a trader goes there. */
  readonly scales?: boolean | undefined;
}

/** `Input` names an input. A bar can have another color than its plot, see `PlotValues`. */
export type Plot<Input extends string = string> =
  | ({
      readonly type: 'line';
      readonly color: Input;
      /** In CSS pixels. Without it the line has 1.5. */
      readonly width?: Input | undefined;
    } & Shifted<Input> &
      Scaled)
  | ({
      readonly type: 'points';
      readonly color: Input;
      /** Across, in CSS pixels. Without it a point has 4. */
      readonly width?: Input | undefined;
    } & Shifted<Input> &
      Scaled)
  /** An arrow at each bar that has a text, and the text behind it. */
  | {
      readonly type: 'mark';
      readonly color: Input;
      readonly place: 'above' | 'below';
      /** For what is known only later: draws it so many bars earlier, as `back` of a line. The legend says so. */
      readonly back?: number | Input | undefined;
    }
  /** From the zero line. Without a color they have those of the theme for up and down. */
  | { readonly type: 'columns'; readonly color?: Input | undefined };

/** The area between two plots. `Input` names an input. */
export interface PlotFill<Input extends string = string> {
  readonly between: readonly [plot: string, other: string];
  readonly color: Input;
  /** Where the first plot is below the other one. Default: `color`. */
  readonly below?: Input | undefined;
  /** A number input, in percent. Without it the area has 10. */
  readonly opacity?: Input | undefined;
}

/** Everything of an indicator that is plain data. Names and labels are English. The chart translates them. */
export interface IndicatorDefinition<Id extends string = string, D extends InputDefinitions = InputDefinitions> {
  /** Stored in saved lists, so it must never change. */
  readonly id: Id;
  readonly name: string;
  /** What the name stands for, below it in the menu: 'Simple moving average'. */
  readonly description?: string | undefined;
  /** Other words that the search in the menu finds it by, such as an older name: `['MA', 'mean']`. Nobody sees them. */
  readonly keywords?: readonly string[] | undefined;
  /** Beside its name in the menu: path data of an SVG, 24 by 24, drawn as a line. */
  readonly icon?: string | undefined;
  /** The heading that it stands under in the menu. */
  readonly group?: string | undefined;
  readonly inputs: D;
  readonly pane: 'main' | 'own';
  /** Of an own pane only. Default: what is visible. */
  readonly range?: { readonly min: number; readonly max: number } | undefined;
  /** Lines at these values, in an own pane only. */
  readonly levels?: readonly number[] | undefined;
  /** Of an own pane only. Default: two more than a price. */
  readonly decimals?: number | undefined;
  // That a plot names inputs that exist is in `Defined`. Here it would keep TypeScript 5 from taking an indicator with
  // inputs of its own where any one fits.
  readonly plots: Readonly<Record<string, Plot>>;
  /** Below the plots. */
  readonly fills?: readonly PlotFill[] | undefined;
}

type Text = ModuleChart['text'];

/** For the developer, whatever the language of the chart is. */
export const english: Text = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (_, value: string) => String(values[value]));

/** Beyond this a pane has no axis. */
const MAX_VALUE = 1e100;

const isNumber = (input: InputDefinition | undefined): input is NumberInput =>
  input?.type === 'integer' || input?.type === 'number';

/** The widest line and the largest point, in CSS pixels. A wider one would cover the chart. */
const MOST_WIDTH = 50;

/**
 * The inputs with the limits that drawing has. Whatever limits a width or an opacity has of its own: a frame cannot be drawn with
 * 500 percent, and that would end the drawing of all indicators.
 */
function drawable({ inputs, plots, fills = [] }: IndicatorDefinition): [string, InputDefinition][] {
  const widths = new Set(Object.values(plots).map((plot) => ('width' in plot ? plot.width : undefined)));
  const opacities = new Set(fills.map(({ opacity }) => opacity));
  return Object.entries(inputs).map(([name, input]) => {
    const limit = widths.has(name) ? MOST_WIDTH : opacities.has(name) ? 100 : null;
    if (limit === null || !isNumber(input)) {
      return [name, input];
    }
    return [name, { ...input, min: Math.max(0, input.min ?? 0), max: Math.min(limit, input.max ?? limit) }];
  });
}

/** What is missing takes its default. The errors are by input, and what `validate` found is under ''. */
export function checkInputs(
  indicator: IndicatorDefinition & { validate?(inputs: InputValues): string | null },
  inputs: InputValues,
  text: Text,
): { values: InputValues } | { errors: Record<string, string> } {
  const given = new Map<string, unknown>(Object.entries(inputs));
  const errors: Record<string, string> = {};
  const values: InputValues = {};
  for (const [name, input] of drawable(indicator)) {
    const value = given.get(name) === undefined ? input.default : given.get(name);
    given.delete(name);
    const reason = reasonAgainst(input, value, text);
    if (reason === null) {
      values[name] = value as InputValue;
    } else {
      errors[name] = reason;
    }
  }
  // A typo would do nothing, and nobody would find it.
  for (const name of given.keys()) {
    errors[name] = text('Unknown setting');
  }
  if (Object.keys(errors).length) {
    return { errors };
  }
  Object.freeze(values);
  const reason = indicator.validate?.(values);
  return reason ? { errors: { '': text(reason) } } : { values };
}

function flawOfFills({ inputs, plots, fills = [] }: IndicatorDefinition): string | null {
  if (!Array.isArray(fills)) {
    return 'has fills that are no list';
  }
  for (const { between, color, below = color, opacity } of fills as readonly PlotFill[]) {
    if (!Array.isArray(between) || between.length !== 2 || !between.every((plot) => Object.hasOwn(plots, plot))) {
      return `has a fill between ${JSON.stringify(between)}, which are not two of its plots`;
    }
    if (between.some((plot) => plots[plot]?.type === 'mark')) {
      return 'has a fill beside marks, which have no height';
    }
    for (const each of [color, below]) {
      if (inputs[each]?.type !== 'color') {
        return `has a fill that needs a color input, "${each}" is none`;
      }
    }
    if (opacity !== undefined && !isNumber(inputs[opacity])) {
      return `has a fill that needs a number input for its opacity, "${opacity}" is none`;
    }
  }
  return null;
}

// Stryker disable BooleanLiteral: only the names count
/** Known kinds. A record, so that one more in the types has to be here too. */
export const INPUT_TYPES: Readonly<Record<InputDefinition['type'], true>> = {
  integer: true,
  number: true,
  color: true,
  switch: true,
  choice: true,
  source: true,
};
// Stryker restore BooleanLiteral

/** What is wrong with the options of a choice, or null. They are saved with the chart. */
function flawOfOptions(
  name: string,
  { options, labels = {} }: Extract<InputDefinition, { type: 'choice' }>,
): string | null {
  if (!Array.isArray(options) || !options.length) {
    return `has no options for the input "${name}"`;
  }
  if (!options.every((option) => option && typeof option === 'string')) {
    return `has an option of the input "${name}" that is no text`;
  }
  const twice = options.find((option, i) => options.indexOf(option) !== i);
  if (twice !== undefined) {
    return `has the option "${twice}" twice for the input "${name}"`;
  }
  if (!isObject(labels)) {
    return `has labels that are no object for the input "${name}"`;
  }
  const other = Object.keys(labels).find((option) => !options.includes(option));
  if (other !== undefined) {
    return `has a label for "${other}", which is no option of the input "${name}"`;
  }
  return Object.values(labels).every((label) => typeof label === 'string')
    ? null
    : `has a label of the input "${name}" that is no text`;
}

/** What is wrong with one input, or null. */
function flawOfInput(name: string, input: InputDefinition): string | null {
  // JSON can have null in its place.
  const type = input?.type;
  if (!Object.hasOwn(INPUT_TYPES, String(type))) {
    return `has the input "${name}" of the unknown type "${type}", the types are ${Object.keys(INPUT_TYPES).join(', ')}`;
  }
  if (!input.label || typeof input.label !== 'string') {
    return `has no label for the input "${name}"`;
  }
  if (input.type === 'choice') {
    return flawOfOptions(name, input);
  }
  if (!isNumber(input)) {
    return null;
  }
  return [input.min, input.max].every((limit) => limit === undefined || typeof limit === 'number')
    ? null
    : `has a limit of the input "${name}" that is no number`;
}

const MOST_SHIFT = 500;

/** What stands before the name of the plot, and after it. */
function flawOfPlot(plot: Plot | undefined, inputs: InputDefinitions): readonly [string, string] | null {
  if (!['line', 'points', 'columns', 'mark'].includes(plot?.type as string)) {
    return ['has the', 'of an unknown type'];
  }
  const { type, color, scales } = plot as { type: string; color?: string; scales?: unknown };
  if (scales !== undefined && (typeof scales !== 'boolean' || (type !== 'line' && type !== 'points'))) {
    return ['', 'takes "scales" as true or false, and only as a line or points'];
  }
  if (type === 'columns' && color === undefined) {
    return null;
  }
  if (inputs[color!]?.type !== 'color') {
    return ['', `needs a color input, "${color}" is none`];
  }
  if (type === 'columns') {
    return null;
  }
  const { width, ahead, back, place } = plot as { [Key in 'width' | 'ahead' | 'back' | 'place']?: string };
  if (type === 'mark') {
    if (place !== 'above' && place !== 'below') {
      return ['', 'needs a place, "above" or "below"'];
    }
    if (ahead !== undefined || width !== undefined) {
      return ['', 'is a mark, which has no "ahead" and no "width"'];
    }
  }
  if (width !== undefined && !isNumber(inputs[width])) {
    return ['', `needs a number input for its width, "${width}" is none`];
  }
  if (ahead !== undefined && back !== undefined) {
    return ['', 'cannot be drawn ahead and back'];
  }
  for (const shift of [ahead, back]) {
    const input = typeof shift === 'string' ? inputs[shift] : undefined;
    const [min, max] = input?.type === 'integer' ? [input.min ?? 0, input.max ?? Infinity] : [shift, shift];
    if (shift !== undefined && !(Number.isInteger(min) && (min as number) >= 1 && (max as number) <= MOST_SHIFT)) {
      return [
        '',
        `needs 1 to ${MOST_SHIFT} bars, or an integer input that cannot leave that, not ${JSON.stringify(shift)}`,
      ];
    }
  }
  return null;
}

/** What is wrong with the plain data of a definition, or null. Untyped code gets here too. */
export function flawOfDefinition(indicator: IndicatorDefinition): string | null {
  const {
    id,
    name,
    description = '',
    keywords = [],
    icon = 'M0 0',
    group = '',
    inputs,
    pane,
    range,
    levels = [],
    decimals = 0,
    plots,
  } = indicator;
  if (!id || typeof id !== 'string' || !name || typeof name !== 'string') {
    return 'needs an id and a name';
  }
  if (typeof description !== 'string' || typeof group !== 'string') {
    return 'has a description or a group that is no text';
  }
  if (!Array.isArray(keywords) || !keywords.every((word) => typeof word === 'string')) {
    return 'has keywords that are no list of texts';
  }
  if (!icon || typeof icon !== 'string') {
    return 'needs an icon as the path data of an SVG';
  }
  if (!isObject(inputs) || !isObject(plots)) {
    return 'needs inputs and plots';
  }
  // An assignment to that name would change the object and not one of its members.
  if ([inputs, plots].some((names) => Object.hasOwn(names, '__proto__'))) {
    return 'cannot have an input or a plot with the name "__proto__"';
  }
  if (pane !== 'main' && pane !== 'own') {
    return 'needs a pane, "main" or "own"';
  }
  if (pane === 'main' && (range || indicator.levels || indicator.decimals !== undefined)) {
    return 'can have a range, levels and decimals only in an own pane';
  }
  if (
    range &&
    !(
      Number.isFinite(range.min) &&
      Number.isFinite(range.max) &&
      range.min < range.max &&
      Math.max(-range.min, range.max) < MAX_VALUE
    )
  ) {
    return `cannot have a range from ${range.min} to ${range.max}`;
  }
  if (!Array.isArray(levels)) {
    return 'has levels that are no list';
  }
  if (!levels.every(Number.isFinite)) {
    return `cannot have the levels ${levels.join(', ')}`;
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 20) {
    return `cannot have ${decimals} decimals`;
  }
  for (const [input, definition] of Object.entries(inputs)) {
    const flaw = flawOfInput(input, definition);
    if (flaw) {
      return flaw;
    }
  }
  if (!Object.keys(plots).length) {
    return 'has no plots';
  }
  for (const [plot, definition] of Object.entries(plots)) {
    const flaw = flawOfPlot(definition, inputs);
    if (flaw) {
      return `${flaw[0]} plot "${plot}" ${flaw[1]}`.trimStart();
    }
  }
  const flaw = flawOfFills(indicator);
  if (flaw) {
    return flaw;
  }
  const checked = checkInputs(indicator, {}, english);
  if ('values' in checked) {
    return null;
  }
  const reasons = Object.entries(checked.errors).map(([name, reason]) => (name ? `${name} (${reason})` : reason));
  return `has defaults that are not allowed: ${reasons.join(', ')}`;
}
