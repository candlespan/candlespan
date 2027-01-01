import { isObject } from '../tell-page.ts';
import { colorsOf, partsOf, placesOf } from './colors.ts';
import type { IndicatorDefinition, Values } from './define.ts';
import { MarkTexts, MOST_LETTERS, TOO_MANY_TEXTS } from './mark-texts.ts';
import { isShownText, type ShownText } from '../text.ts';

export type Checked =
  | {
      readonly type: 'values';
      readonly lists: Values;
      readonly from: number;
      readonly warmup: number;
      readonly note: ShownText | null;
    }
  | { readonly type: 'more'; readonly bars: number }
  | { readonly type: 'problem'; readonly problem: ShownText; readonly again: 'bars' | 'change' | 'press' };

interface Sent {
  bars: number;
  known: number;
  complete: boolean;
}

type Definition = Pick<IndicatorDefinition, 'inputs' | 'plots'>;

/** Throws a RangeError of ours. */
type Refuse = (message: string) => never;

/** A text in quotes, or it would read like a number. */
const quoted = (value: unknown) => (typeof value === 'string' ? `"${value}"` : value);

function listOf(
  plot: string,
  list: unknown,
  from: number,
  bars: number,
  marks: MarkTexts | null,
  refuse: Refuse,
): Float64Array {
  if (!Array.isArray(list) && !ArrayBuffer.isView(list)) {
    refuse(
      `the plot "${plot}" is no list. JSON.stringify makes an object of a Float64Array, so send Array.from(values)`,
    );
  }
  const values = list as ArrayLike<unknown>;
  const { length } = values;
  if (length !== bars - from) {
    refuse(`the plot "${plot}" has ${length} values for ${bars - from} bars from bar ${from} on`);
  }
  const copy = new Float64Array(length);
  // Not forEach, which leaves out holes.
  for (let i = 0; i < length; i++) {
    const value = values[i];
    if (marks) {
      if (value !== null && typeof value !== 'string') {
        refuse(`the plot "${plot}" has ${quoted(value)} for bar ${from + i}, which is neither a text nor null`);
      }
      const text = (value ?? '') as string;
      if (text.length > MOST_LETTERS) {
        refuse(
          `the plot "${plot}" has a text of ${text.length} characters for bar ${from + i}, and ${MOST_LETTERS} are the most`,
        );
      }
      copy[i] = marks.numberOf(text) ?? refuse(`the plot "${plot}" ${TOO_MANY_TEXTS}`);
      continue;
    }
    if (value !== null && !Number.isNaN(value) && !Number.isFinite(value)) {
      refuse(`the plot "${plot}" has ${quoted(value)} for bar ${from + i}, which is neither a finite number nor null`);
    }
    copy[i] = value === null ? NaN : (value as number);
  }
  return copy;
}

function textOf(name: string, shown: unknown, refuse: Refuse): ShownText {
  if (isObject(shown)) {
    const { text, values } = shown as ShownText;
    const copy = { text, values: isObject(values) ? { ...values } : values };
    // An empty one would leave a trader without a reason.
    if (text && isShownText(copy)) {
      return copy;
    }
  }
  return refuse(`"${name}" needs a text`);
}

function read(answer: unknown, sent: Sent, definition: Definition, texts: MarkTexts, refuse: Refuse): Checked {
  const plots = Object.keys(definition.plots);
  if (!isObject(answer)) {
    refuse('the answer is no object');
  }
  const { type, values, from = 0, warmup, note, bars, problem, again } = answer as Record<string, unknown>;
  if (type === 'more') {
    if (typeof bars !== 'number' || !(bars > sent.bars)) {
      refuse(`"more" asks for ${quoted(bars)} bars and got ${sent.bars}`);
    }
    if (sent.complete) {
      refuse(`"more" asks for ${bars} bars, and ${sent.bars} are all there are`);
    }
    return { type, bars };
  }
  if (type === 'problem') {
    const text = textOf('problem', problem, refuse);
    if (again !== 'bars' && again !== 'change' && again !== 'press') {
      refuse(`"again" is "${again}"`);
    }
    return { type, problem: text, again };
  }
  if (type !== 'values') {
    refuse(`the answer has the unknown type "${type}"`);
  }

  if (typeof from !== 'number' || !Number.isInteger(from) || from < 0 || from > sent.known) {
    refuse(`"from" is ${quoted(from)}, and the page has the values of ${sent.known} bars`);
  }
  if (typeof warmup !== 'number' || !Number.isFinite(warmup) || warmup < 0) {
    refuse(`"warmup" has to be a number from 0 on, not ${quoted(warmup)}`);
  }
  const given = new Map<string, unknown>(isObject(values) ? Object.entries(values) : []);
  for (const plot of given.keys()) {
    if (!plots.includes(plot)) {
      refuse(`values for the unknown plot "${plot}"`);
    }
  }
  const lists = plots.flatMap((plot) => {
    const { values, colors } = partsOf(given.get(plot) ?? refuse(`no values for the plot "${plot}"`));
    const list = [
      plot,
      listOf(plot, values, from, sent.bars, definition.plots[plot]!.type === 'mark' ? texts : null, refuse),
    ] as const;
    if (colors === undefined) {
      return [list];
    }
    const places = placesOf(colors, definition, sent.bars - from, from, (what) => refuse(`the plot "${plot}" ${what}`));
    return [list, [colorsOf(plot), places] as const];
  });
  return {
    type,
    lists: Object.fromEntries(lists),
    from,
    warmup: Math.ceil(warmup),
    note: note === undefined ? null : textOf('note', note, refuse),
  };
}

/**
 * A copy of an answer that can be used. Throws why it cannot, for the developer. `lists` begin at `from`, with NaN for null.
 * Every part is read once: it is foreign and can have getters. `texts`: those of its marks go in there.
 */
export function checkAnswer(answer: unknown, sent: Sent, definition: Definition, texts = new MarkTexts()): Checked {
  let refused: RangeError | undefined;
  try {
    return read(answer, sent, definition, texts, (message) => {
      throw (refused = new RangeError(message));
    });
  } catch (cause) {
    throw refused ?? new TypeError('the answer cannot be read', { cause });
  }
}
