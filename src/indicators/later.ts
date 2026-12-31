import { isObject } from '../tell-page.ts';
import type { ShownText } from '../text.ts';
import type { Bar } from '../types.ts';
import {
  flawOfDefinition,
  type IndicatorDefinition,
  type InputDefinitions,
  type InputValuesOf,
} from '../definition.ts';
import { copyOfDefinition, flawOfFields } from './copy.ts';
import type { About, Rules } from './define.ts';

export type { ShownText } from '../text.ts';

/** One per bar, null for none. A mark has texts, up to 40 letters each. As JSON only normal arrays: `JSON.stringify` makes an object of a Float64Array. */
type PlotList = ArrayLike<number | null> | ArrayLike<string | null>;

/** With `colors` a bar has the color of the input with this name, and with null that of its plot. */
export type PlotValues = PlotList | { readonly values: PlotList; readonly colors: readonly (string | null)[] };

/** One whose values come later than the frame, for example a study that your server calculates. */
export interface LaterIndicator<Id extends string = string, D extends InputDefinitions = InputDefinitions>
  extends IndicatorDefinition<Id, D>, Rules<D> {
  /** Behind the title in its row, for example 'by {author}'. */
  readonly credit?: ShownText | undefined;
  /**
   * 'close', the default: `run` gets closed bars only, and is called when one has closed. So your server is asked once per bar, and
   * the open bar has no value. 'price': also with a new price, as soon as the call before has ended.
   */
  readonly runs?: 'close' | 'price' | undefined;
  /** How long the value at the newest bar of a run may be behind the price, 0 to 1000 ms. Default 1000. */
  readonly lag?: number | undefined;
  /**
   * Called for the newest bars, never without a bar and never while an earlier call of the same row is running. One whose `signal`
   * has aborted counts as ended. What is drawn meanwhile is the chart's business. `signal` aborts when nobody wants the answer. A
   * rejection, or no answer within 60 s, is an error of yours: `onError` hears of it, and the row says so. It is called again after
   * about 2, 10 and 60 s, then by "Try again", and in any case when a bar has closed. A call for a closed bar that fails too sets no
   * new times. A new price alone does not call it in this time.
   */
  run(request: LaterRequest<D>, signal: AbortSignal): Promise<LaterAnswer>;
}

type WithoutColors<D extends InputDefinitions> = {
  readonly [Name in keyof D as D[Name]['type'] extends 'color' ? never : Name]: InputValuesOf<D>[Name];
};

export interface LaterRequest<D extends InputDefinitions = InputDefinitions> extends About {
  /** The last one has `closed: true` if it changes no more, also when your datafeed does not say so. */
  readonly bars: readonly Bar[];
  /** Without colors: they change no number, and another one makes no call. */
  readonly inputs: WithoutColors<D>;
  /** The page still has the values of so many of the first bars, from an earlier answer over the same ones. You can leave them out, see `from`. */
  readonly known?: number | undefined;
  /** The trader has pressed "Start again" or "Try again". A server that remembers what it has stopped forgets that now. */
  readonly pressed?: boolean | undefined;
}

export type LaterAnswer =
  | {
      readonly type: 'values';
      readonly values: Readonly<Record<string, PlotValues>>;
      /** The number of the bar that the lists begin with, counted from 0, at most `known` of the request. Default 0: all bars. */
      readonly from?: number | undefined;
      /** So many of the first bars are hidden, and older ones are loaded for them. Not where history begins. */
      readonly warmup: number;
      /** Shown in the row as long as the values are, for example 'Without the trades of today'. */
      readonly note?: ShownText | undefined;
    }
  /** Not known yet: the chart loads until it has so many bars, or all of history, and calls again. Until then there are no values. */
  | { readonly type: 'more'; readonly bars: number }
  /**
   * No values, and the row says why. `again` says what leads to the next call: 'bars' a new or an older bar, 'change' another
   * symbol, interval or input (then the form says it too), 'press' only the button in the row. Besides that only another object for this id does, for example a new
   * version. Other changes in the `state` of a source do not.
   */
  | { readonly type: 'problem'; readonly problem: ShownText; readonly again: 'bars' | 'change' | 'press' };

const MOST_LAG = 1000;

export function isShownText(text: ShownText): boolean {
  if (!isObject(text) || typeof text.text !== 'string') {
    return false;
  }
  const { values = {} } = text;
  return isObject(values) && Object.values(values).every((value) => ['string', 'number'].includes(typeof value));
}

function flawOf(study: LaterIndicator): string | null {
  const { runs = 'close', lag = 0, credit } = study;
  if (typeof study.run !== 'function') {
    return 'needs the function run';
  }
  if (runs !== 'close' && runs !== 'price') {
    return `can have runs "close" or "price", not "${runs}"`;
  }
  if (typeof lag !== 'number' || !(lag >= 0 && lag <= MOST_LAG)) {
    return `cannot have a lag of ${lag}`;
  }
  return credit === undefined || isShownText(credit) ? null : 'has a credit without a text';
}

const copies = new WeakMap<LaterIndicator, LaterIndicator>();

/**
 * Throws a RangeError for a study that cannot work. A frozen copy, and the same one for the same object: a list that is handed over
 * again makes no new call.
 */
export function checkedLater(study: LaterIndicator): LaterIndicator {
  const known = copies.get(study);
  if (known) {
    return known;
  }
  const flaw = flawOfFields(study) ?? flawOfDefinition(study) ?? flawOf(study);
  if (flaw) {
    throw new RangeError(`Indicator "${study.id}": ${flaw}`);
  }
  const { credit, runs, lag } = study;
  const copy = Object.freeze({
    ...copyOfDefinition(study),
    credit: credit && Object.freeze({ ...credit, values: credit.values && Object.freeze({ ...credit.values }) }),
    runs,
    lag,
    run: study.run.bind(study),
  });
  copies.set(study, copy);
  return copy;
}

/** The names of the inputs that a run gets: all but the colors. */
export const runInputs = ({ inputs }: IndicatorDefinition): readonly string[] =>
  Object.keys(inputs).filter((name) => inputs[name]!.type !== 'color');
