import { colorsOf, partsOf, placesOf } from './colors.ts';
import type { Indicator, Values } from './define.ts';
import { MarkTexts, MOST_LETTERS, TOO_MANY_TEXTS } from './mark-texts.ts';

/** What is drawn, and the texts of the marks in it. */
export interface Shown {
  readonly values: Values;
  readonly texts: MarkTexts;
}

/** So much longer than it has to be, a list has room for the bars to come. */
const ROOM = 1.25;

/** The values of an indicator as they are drawn: checked, and one list for each plot, into which later results go too. */
export class Cells {
  /** So many bars at the front show nothing. */
  readonly hidden: number;
  private readonly indicator: Indicator;
  private readonly lists = new Map<string, Float64Array>();
  private readonly texts = new MarkTexts();

  constructor(indicator: Indicator, hidden: number) {
    this.indicator = indicator;
    this.hidden = hidden;
  }

  shown(length: number): Shown {
    return {
      values: Object.fromEntries([...this.lists].map(([name, list]) => [name, list.subarray(0, length)])),
      texts: this.texts,
    };
  }

  /**
   * Takes over what was calculated for the bars from `first` to before `end`, of `length`. Throws for a result that does not belong to
   * these bars, because a line would be shifted.
   */
  write(result: ReturnType<Indicator['calculate']>, first: number, end: number, length: number): void {
    const { indicator, hidden, texts } = this;
    for (const [plot, { type }] of Object.entries(indicator.plots)) {
      const { values: given, colors } = partsOf(result[plot]);
      const values = given as ArrayLike<unknown> | null | undefined;
      if (values?.length === undefined) {
        throw new TypeError(`calculate gave nothing for the plot "${plot}"`);
      }
      if (values.length !== end - first) {
        throw new RangeError(`calculate gave ${values.length} values for ${end - first} bars`);
      }
      const refuse = (what: string): never => {
        throw new RangeError(`calculate gave a plot "${plot}" that ${what}`);
      };
      const shown = this.list(plot, first, length);
      for (let i = first; i < end; i++) {
        const value = i < hidden ? null : values[i - first];
        if (type === 'mark') {
          shown[i] =
            typeof value === 'string' ? (texts.numberOf(value.slice(0, MOST_LETTERS)) ?? refuse(TOO_MANY_TEXTS)) : NaN;
        }
        // Not converted: null would become a 0 that looks like a value.
        else {
          shown[i] = typeof value === 'number' && Number.isFinite(value) ? value : NaN;
        }
      }
      if (colors !== undefined) {
        this.list(colorsOf(plot), first, length).set(placesOf(colors, indicator, end - first, first, refuse), first);
      }
    }
  }

  /** The list of this name with room for `length` values. Those before `first` are in it. */
  private list(name: string, first: number, length: number): Float64Array {
    const list = this.lists.get(name);
    if (list && list.length >= length) {
      return list;
    }
    const longer = new Float64Array(first ? Math.ceil(length * ROOM) : length);
    if (list) {
      longer.set(list.subarray(0, first));
    }
    this.lists.set(name, longer);
    return longer;
  }
}
