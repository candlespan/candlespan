/** CSS pixels from the top left of the pane. */
export type Px = readonly [x: number, y: number];

export type Shape = LineShape | FillShape | TextShape;

export interface LineShape {
  readonly line: readonly [Px, Px];
  /** Goes on to that side of the picture. */
  readonly extend?: 'left' | 'right' | 'both' | undefined;
  readonly color: string;
  /** In CSS pixels, default 1. */
  readonly width?: number | undefined;
  /** Dots are not for a tool: they say that a place is a guess. */
  readonly dashed?: boolean | undefined;
}

/** Below the candles, with an outline that can be grabbed above them. A press inside only selects. */
export interface FillShape {
  /** Its corners in their order, three or more, bulging nowhere inwards. */
  readonly fill: readonly [Px, Px, Px, ...Px[]];
  readonly color: string;
  /** 0 to 1, default 0.15. */
  readonly opacity?: number | undefined;
  /** `false`: no line around it, and then only its inside can be pressed. Default `true`. */
  readonly outline?: boolean | undefined;
}

/** On the background of the chart, so that it can be read over candles. */
export interface TextShape {
  readonly text: string;
  /** The middle of its left end, or of what `align` says. */
  readonly at: Px;
  readonly color: string;
  readonly align?: 'left' | 'center' | 'right' | undefined;
  /** In CSS pixels, default 12. */
  readonly size?: number | undefined;
}

/** N things of a kind, as a tuple: two points are `[a, b]`. */
export type Several<N extends number, T, L extends readonly T[] = readonly []> = number extends N
  ? readonly T[]
  : L['length'] extends N
    ? L
    : Several<N, T, readonly [...L, T]>;

/** One thing for each point of a tool: N of them, or at least so many if it has `maxPoints`, which is M. */
export type ForPoints<N extends number, M extends number | undefined, T> = [M] extends [number]
  ? readonly [...Several<N, T>, ...T[]]
  : Several<N, T>;

export type DrawingInput =
  | {
      readonly type: 'integer';
      readonly label: string;
      readonly default: number;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
      /** Behind the number on a button: 'px'. */
      readonly unit?: string | undefined;
    }
  | { readonly type: 'color'; readonly label: string; readonly default: string }
  | {
      readonly type: 'text';
      readonly label: string;
      readonly default: string;
      /** Characters. Default 100. */
      readonly max?: number | undefined;
    }
  | {
      /** A text with numbers between spaces, `numbersIn` reads it. A point or a comma is the decimal sign. */
      readonly type: 'numbers';
      readonly label: string;
      readonly default: string;
      /** So many of them. Default 20. */
      readonly max?: number | undefined;
    }
  | {
      readonly type: 'choice';
      readonly label: string;
      readonly options: readonly string[];
      readonly default: string;
      readonly labels?: Readonly<Record<string, string>> | undefined;
      /** Path data in a square of 24. With them the button shows a picture and no word. */
      readonly icons?: Readonly<Record<string, string>> | undefined;
    };
export type DrawingInputs = Readonly<Record<string, DrawingInput>>;
export type DrawingInputValues = Readonly<Record<string, number | string>>;
type ValueOf<I extends DrawingInput> = I extends { type: 'integer' }
  ? number
  : I extends { type: 'choice'; options: readonly (infer Option)[] }
    ? Option
    : string;
export type DrawingInputValuesOf<D extends DrawingInputs> = { readonly [Name in keyof D]: ValueOf<D[Name]> };

export interface ToDraw<D extends DrawingInputs, N extends number, M extends number | undefined = undefined> {
  /** One that is older than the loaded bars stands far left of the pane, if `time` of the tool allows it. */
  readonly points: ForPoints<N, M, Px>;
  readonly prices: ForPoints<N, M, number>;
  /** The number of the bar that each one stands at, to count them. It changes when older bars load. Null: older than those. */
  readonly bars: ForPoints<N, M, number | null>;
  /** The bar with such a number. Undefined right of the last one. The same function until one of the bars changes, so what you have counted can be kept for it, in a `WeakMap`. */
  barAt(
    number: number,
  ): { readonly open: number; readonly high: number; readonly low: number; readonly close: number } | undefined;
  readonly inputs: DrawingInputValuesOf<D>;
  /** Of the pane. */
  readonly width: number;
  readonly height: number;
  y(price: number): number;
  /** As the price axis writes it. */
  format(price: number): string;
  /** In the language of the chart, for words that are not a trader's. */
  text(english: string, values?: Record<string, string | number>): string;
  /** '+4.50%' for 4.5, in the language of the chart. */
  percent(change: number): string;
  /** A number that is no price, such as a ratio: '1,618' for 1.618 in German. `decimals`: always so many. */
  number(value: number, decimals?: number): string;
}

/** The number of the point whose time it moves, and of the one whose price. */
export type Handle = readonly [time: number, price: number];

/** A tool only says what stands where. The picture and what can be grabbed both follow from it. */
export interface DrawingTool<
  Id extends string = string,
  D extends DrawingInputs = DrawingInputs,
  N extends number = number,
  M extends number | undefined = undefined,
> {
  /** Stored, so it must never change. */
  readonly id: Id;
  /** English, translated like `text`. */
  readonly name: string;
  /** Tools with the same one share a button. English, translated like `name`. Missing: it has a button of its own. */
  readonly group?: string | undefined;
  /** Path data of an SVG, 24 by 24. */
  readonly icon?: string | undefined;
  /** With Alt, as in `KeyboardEvent.code`: 'KeyT', or 'Shift+KeyR'. */
  readonly key?: string | undefined;
  readonly points: N;
  /** Then `points` is the least number, and the trader says when it is done: with a press at the last point, a second Enter or our button "Finish". */
  readonly maxPoints?: M | undefined;
  /**
   * It is drawn with one drag, as with a pen, and not point by point. Its points stand between bars too, without the magnet and
   * without ticks, at most `maxPoints` of them. Afterwards only all of it can be moved.
   */
  readonly freehand?: boolean | undefined;
  /**
   * What the times of its points decide. 'slope': how steep a line is, so it is not drawn while one of them is not loaded.
   * Default from two points on. 'ends': only where something begins and ends, as for a box. Default for one point. 'none':
   * nothing, as for a horizontal line, which is never a guess.
   */
  readonly time?: 'slope' | 'ends' | 'none' | undefined;
  /** Its lines go on beyond its points, whatever its inputs say. One with an input `extend` that is not 'none' does so anyway. */
  readonly endless?: boolean | undefined;
  /** `{ 2: 1 }`: the third point always has the time of the second one, so nobody is asked for it. */
  readonly timeFrom?: Readonly<Record<number, number>> | undefined;
  /** What its points are called, for one where 'Point 2' says too little. English, translated like `name`. */
  readonly pointNames?: Several<N, string> | undefined;
  /** 'none': their prices say nothing, as for a vertical line. Then nobody reads them or can type one. */
  readonly price?: 'none' | undefined;
  /** Its settings open once it has been drawn by hand, for one that begins with words. Not without our buttons. */
  readonly opensForm?: boolean | undefined;
  /** What can be dragged of a selected drawing. Default: each of its points. A corner of a box has the time of one point and the price of the other. */
  readonly handles?: readonly Handle[] | undefined;
  readonly inputs: D;
  /** Where its points are seen and dragged, in their order. For one whose prices say nothing, and that stands at others. Default: where they were set. */
  pointsAt?(drawing: ToDraw<D, N, M>): ForPoints<N, M, Px>;
  /** Called in every frame, so no work that takes time. Shapes may lie outside of the pane. */
  shapes(drawing: ToDraw<D, N, M>): readonly Shape[];
}
// Each tool takes its own points and inputs, so nothing narrower fits all of them.
export type AnyTool = DrawingTool<any, any, any, any>;

export const timeOf = ({ time, points }: AnyTool): 'slope' | 'ends' | 'none' => time ?? (points > 1 ? 'slope' : 'ends');

/** Whether a drawing of this tool can have so many points. */
export const takes = ({ points, maxPoints = points }: AnyTool, count: number): boolean =>
  count >= points && count <= maxPoints;

/** `count`: of the points that the drawing has. */
export const handlesOf = ({ handles, freehand }: AnyTool, count: number): readonly Handle[] =>
  freehand ? [] : (handles ?? Array.from({ length: count }, (_, i) => [i, i]));

/** One thing for each point, without those of points that take the time of another one. */
export const ofOwnTimes = <T>(each: readonly T[], { timeFrom }: AnyTool): readonly T[] =>
  each.filter((_, i) => timeFrom?.[i] === undefined);

// What several of our tools have.
export const COLOR = { type: 'color', label: 'Color', default: '#8b5cf6' } as const;
export const WIDTH = { type: 'integer', label: 'Line width', default: 2, min: 1, max: 10, unit: 'px' } as const;
export const STYLE = {
  type: 'choice',
  label: 'Line style',
  options: ['solid', 'dashed'],
  labels: { solid: 'Solid', dashed: 'Dashed' },
  icons: { solid: 'M3 12h18', dashed: 'M3 12h4M10 12h4M17 12h4' },
  default: 'solid',
} as const;
/** Of a trader, at the line. Nothing is drawn for an empty one. */
export const TEXT = { type: 'text', label: 'Text', default: '' } as const;
/** Of words. */
export const SIZE = {
  type: 'choice',
  label: 'Size',
  options: ['12', '14', '18', '24', '32'],
  default: '14',
} as const;
export const EXTEND = {
  type: 'choice',
  label: 'Extend',
  options: ['none', 'right', 'both'],
  labels: { none: 'Not extended', right: 'Right', both: 'Both sides' },
  icons: {
    none: 'M6.5 12h11M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    right: 'M6.5 12H21M17 8l4 4-4 4M2.5 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    both: 'M3 12h18M17 8l4 4-4 4M7 8l-4 4 4 4',
  },
  default: 'none',
} as const;

/** Gives the tool its types, and freezes it. */
export function defineDrawing<
  const Id extends string,
  const D extends DrawingInputs,
  const N extends 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10,
  const M extends number | undefined = undefined,
>(tool: DrawingTool<Id, D, N, M>): DrawingTool<Id, D, N, M> {
  Object.values(tool.inputs).forEach(Object.freeze);
  Object.freeze(tool.inputs);
  return Object.freeze(tool);
}

/** Of an input 'numbers'. Null: something in it is no number. */
export function numbersIn(text: string): readonly number[] | null {
  const words = text.trim().split(/\s+/);
  return words.every((word) => /^-?(\d+[.,]?\d*|[.,]\d+)$/.test(word))
    ? words.map((word) => Number(word.replace(',', '.')))
    : null;
}

/** What a value has to be, or null if it is. */
function wantedBy(input: DrawingInput, value: unknown): string | null {
  if (input.type === 'text') {
    const { max = 100 } = input;
    return typeof value === 'string' && value.length <= max ? null : `a text of at most ${max} characters`;
  }
  if (input.type === 'numbers') {
    const { max = 20 } = input;
    const count = typeof value === 'string' ? (numbersIn(value)?.length ?? 0) : 0;
    return count && count <= max ? null : `1 to ${max} numbers between spaces`;
  }
  if (input.type === 'integer') {
    const { min = -Infinity, max = Infinity } = input;
    return Number.isInteger(value) && (value as number) >= min && (value as number) <= max
      ? null
      : `a whole number from ${min} to ${max}`;
  }
  if (input.type === 'color') {
    return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? null : `a color like ${input.default}`;
  }
  return input.options.includes(value as string) ? null : `one of ${input.options.join(', ')}`;
}

/** What is missing takes its default. Throws for a name that the tool does not have and for a value that does not fit. */
export function checkInputs(tool: AnyTool, given: Readonly<Record<string, unknown>>): DrawingInputValues {
  const inputs: DrawingInputs = tool.inputs;
  const unknown = Object.keys(given).find((name) => !Object.hasOwn(inputs, name));
  if (unknown !== undefined) {
    throw new RangeError(`${tool.id}: there is no input "${unknown}"`);
  }
  return Object.freeze(
    Object.fromEntries(
      Object.entries(inputs).map(([name, input]) => {
        const value = given[name] === undefined ? input.default : given[name];
        const wanted = wantedBy(input, value);
        // A text has its quotes, or `got 2` would not say that it is no number.
        const got = typeof value === 'string' ? JSON.stringify(value) : String(value);
        if (wanted) {
          throw new RangeError(`${tool.id}: "${name}" has to be ${wanted}, got ${got}`);
        }
        return [name, value as number | string];
      }),
    ),
  );
}
