// @candlespan/scripts/sdk: all that a script of a trader can import. The build puts it and sdk-functions.ts into one text, because an editor
// shows what stands in it. After a change: node build/sdk-text.ts.
//
// How a script works:
// 1. `start` runs once, before the first bar. Make your averages and your own variables there.
// 2. The function that it returns runs once for every bar, from the oldest to the newest, and returns one value for each plot.
// 3. A script sees one bar at a time and never a later one. What it needs of earlier bars it keeps in its own variables.
// 4. Make each function of this file in `start`, and call it exactly once for every bar, never inside of an `if`. Else the script stops.
// 5. There is no network, no clock, no random number and no other import. The page draws, a script only returns values.
//
// The functions give NaN, or false, until they have seen enough values. A value that is NaN, or endless as after a division by zero,
// gives NaN, or false, at its bar, and after that it is as if this bar had not been there. So one function can feed the next. NaN and
// null draw nothing.

/** One bar. Nothing of it can be changed. All times are those of the exchange, whatever clock your computer has. */
export interface ScriptBar {
  /**
   * When the bar begins, in milliseconds. Only to compare bars: there is no `Date`.
   * ```ts
   * const minutes = (bar.time - lastSignal) / 60_000
   * ```
   */
  readonly time: number;
  /**
   * The first price.
   * ```ts
   * const rising = bar.close > bar.open
   * ```
   */
  readonly open: number;
  /**
   * The highest price so far.
   * ```ts
   * const wholeMove = bar.high - bar.low
   * ```
   */
  readonly high: number;
  /**
   * The lowest price so far.
   * ```ts
   * const lowerShadow = Math.min(bar.open, bar.close) - bar.low
   * ```
   */
  readonly low: number;
  /**
   * The last price. In a bar that is still open it is the price of now.
   * ```ts
   * const average = ema(20)            // in `start`
   * const value = average(bar.close)   // for each bar
   * ```
   */
  readonly close: number;
  /**
   * How much was traded. NaN if there is no volume for this symbol. Then what you add up is a dash and no wrong number.
   * ```ts
   * const money = bar.typical * bar.volume
   * ```
   */
  readonly volume: number;
  /**
   * The middle of the bar: (high + low) / 2.
   * ```ts
   * const aboveMiddle = bar.close > bar.median
   * ```
   */
  readonly median: number;
  /**
   * (high + low + close) / 3.
   * ```ts
   * const money = bar.typical * bar.volume
   * ```
   */
  readonly typical: number;
  /**
   * (open + high + low + close) / 4.
   * ```ts
   * const average = sma(10)           // in `start`
   * const value = average(bar.mean)   // for each bar
   * ```
   */
  readonly mean: number;
  /**
   * False while the bar can still change. A mark that waits for it cannot vanish again.
   * ```ts
   * const mark = bar.closed && bar.close > bar.open ? 'Up' : null
   * ```
   */
  readonly closed: boolean;
  /**
   * The day at the exchange. With it a script begins at the first whole day.
   * ```ts
   * const lastDays = bar.date >= '2026-12-20'
   * ```
   */
  readonly date: string;
  /**
   * The hour at the exchange, 0 to 23. It is 0 in bars of a day or longer.
   * ```ts
   * const morning = bar.hour < 12
   * ```
   */
  readonly hour: number;
  /**
   * The minute at the exchange, 0 to 59.
   * ```ts
   * const beforeTen = bar.hour * 60 + bar.minute < 10 * 60
   * ```
   */
  readonly minute: number;
  /**
   * 1 is Monday, 7 is Sunday.
   * ```ts
   * const friday = bar.weekday === 5
   * ```
   */
  readonly weekday: number;
  /**
   * True at the first bar of a date. A market that trades over midnight has a new date at midnight, in the middle of its trading.
   * ```ts
   * if (bar.newDay) sumOfDay = 0
   * ```
   */
  readonly newDay: boolean;
  /**
   * True at the first bar of a week. It begins on Monday, also when Monday is a holiday.
   * ```ts
   * if (bar.newWeek) highOfWeek = bar.high
   * ```
   */
  readonly newWeek: boolean;
  /**
   * True at the first bar of a month.
   * ```ts
   * if (bar.newMonth) lowOfMonth = bar.low
   * ```
   */
  readonly newMonth: boolean;
}

/** The prices that an input of the type 'source' offers. */
export type PriceName = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';

/** What `start` gets besides the inputs. A script knows nothing else about you, your account or your orders. */
export interface ScriptMarket {
  /**
   * The name of the symbol, as the chart shows it.
   * ```ts
   * const shares = market.symbol === 'ACME' ? 100 : 10
   * ```
   */
  readonly symbol: string;
  /**
   * The smallest step of the price.
   * ```ts
   * const threeSteps = 3 * market.tickSize
   * ```
   */
  readonly tickSize: number;
  /**
   * The time zone of the exchange. `bar.hour` and `bar.date` follow it already.
   * ```ts
   * const newYork = market.timezone === 'America/New_York'
   * ```
   */
  readonly timezone: string;
  /**
   * The interval of the chart.
   * ```ts
   * const daily = market.interval === '1D'
   * ```
   */
  readonly interval: Interval;
}
type Interval = `${number}${'s' | 'm' | 'h' | 'D' | 'W' | 'M'}`;

/**
 * A number. 'integer' takes only whole ones.
 * ```ts
 * length: { type: 'integer', label: 'Length', default: 20, min: 1, max: 500 }
 * ```
 */
export interface NumberInput {
  /** 'integer': whole numbers only. 'number': any number. */
  readonly type: 'integer' | 'number';
  /** What the form shows beside the field. */
  readonly label: string;
  /** The value until it is set in the form. */
  readonly default: number;
  /** The smallest value that the form takes. */
  readonly min?: number | undefined;
  /** The largest value that the form takes. */
  readonly max?: number | undefined;
}
/**
 * A color, written as '#rrggbb'. A plot names it. `start` does not get it, because another color needs no new run.
 * ```ts
 * line: { type: 'color', label: 'Line', default: '#3b82f6' }
 * ```
 */
export interface ColorInput {
  /** A color that a plot can name. */
  readonly type: 'color';
  /** What the form shows beside the field. */
  readonly label: string;
  /** For example '#3b82f6'. */
  readonly default: string;
}
/**
 * On or off. `start` gets true or false.
 * ```ts
 * wait: { type: 'switch', label: 'Only when the bar has closed', default: true }
 * ```
 */
export interface SwitchInput {
  /** On or off. */
  readonly type: 'switch';
  /** What the form shows beside the field. */
  readonly label: string;
  /** true or false. */
  readonly default: boolean;
}
/**
 * One of several words. The word itself is saved with the chart, so never change it. `labels` has what the form shows, which can change.
 * ```ts
 * kind: { type: 'choice', label: 'Average', options: ['simple', 'fast'], default: 'fast', labels: { fast: 'Newer bars count more' } }
 * ```
 */
export interface ChoiceInput {
  /** One of several words. */
  readonly type: 'choice';
  /** What the form shows beside the field. */
  readonly label: string;
  /** The words. They are saved, so never change them. */
  readonly options: readonly string[];
  /** One of the options. */
  readonly default: string;
  /** What the form shows for an option. Without it the option itself. */
  readonly labels?: Readonly<Record<string, string>> | undefined;
}
/**
 * One of the prices of a bar. In the function for a bar write `bar[price]`.
 * ```ts
 * price: { type: 'source', label: 'Price', default: 'close' }
 * ```
 */
export interface SourceInput {
  /** One of the prices of a bar. */
  readonly type: 'source';
  /** What the form shows beside the field. */
  readonly label: string;
  /** For example 'close'. */
  readonly default: PriceName;
}
export type InputDefinition = NumberInput | ColorInput | SwitchInput | ChoiceInput | SourceInput;
export type InputDefinitions = Readonly<Record<string, InputDefinition>>;
export type ValueOf<I extends InputDefinition> = I extends { type: 'integer' | 'number' }
  ? number
  : I extends { type: 'switch' }
    ? boolean
    : I extends { type: 'choice'; options: readonly (infer Option)[] }
      ? Option
      : I extends { type: 'source' }
        ? PriceName
        : string;

type ColorsOf<D> = { [N in keyof D]: D[N] extends { type: 'color' } ? N : never }[keyof D] & string;
type NumbersOf<D> = { [N in keyof D]: D[N] extends { type: 'integer' | 'number' } ? N : never }[keyof D] & string;
type Given<D extends InputDefinitions> = {
  readonly [N in keyof D as D[N] extends { type: 'color' } ? never : N]: ValueOf<D[N]>;
};

/**
 * A line through the values.
 * ```ts
 * average: { type: 'line', color: 'line' }
 * ```
 */
export interface LinePlot<Color extends string, Size extends string> {
  /** A line through the values. NaN and null make a gap. */
  readonly type: 'line';
  /** The name of a color input. */
  readonly color: Color;
  /** The name of a number input. Without it the line is 1.5 pixels wide. */
  readonly width?: Size | undefined;
  /** Draws each value so many bars later, 1 to 500, also right of the last bar. A number, or the name of an integer input with these limits. */
  readonly ahead?: number | Size | undefined;
  /** Draws each value so many bars earlier, 1 to 500. A number, or the name of an integer input with these limits. */
  readonly back?: number | Size | undefined;
}
/**
 * A point for each value.
 * ```ts
 * stop: { type: 'points', color: 'line' }
 * ```
 */
export interface PointsPlot<Color extends string, Size extends string> {
  /** A point for each value. NaN and null draw nothing. */
  readonly type: 'points';
  /** The name of a color input. */
  readonly color: Color;
  /** The name of a number input. Without it a point is 4 pixels across. */
  readonly width?: Size | undefined;
  /** Draws each value so many bars later, 1 to 500, also right of the last bar. A number, or the name of an integer input with these limits. */
  readonly ahead?: number | Size | undefined;
  /** Draws each value so many bars earlier, 1 to 500. A number, or the name of an integer input with these limits. */
  readonly back?: number | Size | undefined;
}
/**
 * Columns from the zero line. They look best in a pane of their own.
 * ```ts
 * difference: { type: 'columns' }
 * ```
 */
export interface ColumnsPlot<Color extends string> {
  /** Columns from the zero line. */
  readonly type: 'columns';
  /** The name of a color input. Without it they have the colors of rising and falling candles. */
  readonly color?: Color | undefined;
}
/**
 * An arrow at a bar, with a short text. Return a text for each bar that has one, and null for the others.
 * ```ts
 * turn: { type: 'mark', place: 'below', color: 'up' }
 * ```
 */
export interface MarkPlot<Color extends string, Size extends string> {
  /** An arrow with a text of up to 40 characters. Null and '' draw nothing. */
  readonly type: 'mark';
  /** Over the bar or under it. */
  readonly place: 'above' | 'below';
  /** The name of a color input. */
  readonly color: Color;
  /** For what is known only later, as `swingHigh` is: draws it so many bars earlier, 1 to 500. A number, or the name of an integer input with these limits. */
  readonly back?: number | Size | undefined;
}
export type ScriptPlot<Color extends string, Size extends string> =
  | LinePlot<Color, Size>
  | PointsPlot<Color, Size>
  | ColumnsPlot<Color>
  | MarkPlot<Color, Size>;
/**
 * The area between two plots.
 * ```ts
 * fills: [{ between: ['upper', 'lower'], color: 'area' }]
 * ```
 */
export interface ScriptFill<Name extends string, Color extends string, Size extends string> {
  /** The names of two plots. */
  readonly between: readonly [plot: Name, other: Name];
  /** The name of a color input. */
  readonly color: Color;
  /** The name of the color input for where the first plot is below the other one. Without it that is `color` too. */
  readonly below?: Color | undefined;
  /** The name of a number input, in percent. Without it the area has 10. */
  readonly opacity?: Size | undefined;
}

/**
 * What a plot gets for a bar. With a color this bar has another one than its plot: the name of a color input, or null.
 * ```ts
 * return { average: { value, color: value > before ? 'up' : 'down' } }
 * ```
 */
export type PlotValue<Color extends string> =
  | number
  | null
  | { readonly value: number | null; readonly color?: Color | null | undefined };
/**
 * What a mark gets for a bar.
 * ```ts
 * return { turn: bar.close > top ? { text: 'New high', color: 'up' } : null }
 * ```
 */
export type MarkValue<Color extends string> =
  | string
  | null
  | { readonly text: string | null; readonly color?: Color | null | undefined };

export interface Script<D extends InputDefinitions, P> {
  /**
   * Its name in the menu and in the legend, up to 60 characters.
   * ```ts
   * name: 'Trend'
   * ```
   */
  readonly name: string;
  /**
   * What stands below the name in the menu, up to 100 characters.
   * ```ts
   * description: 'Where the last 20 bars were'
   * ```
   */
  readonly description?: string | undefined;
  /**
   * What can be set in its form, up to 64 of them.
   * ```ts
   * inputs: { length: { type: 'integer', label: 'Length', default: 20, min: 1 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } }
   * ```
   */
  readonly inputs: D;
  /**
   * 'main', the default: over the candles. 'own': a pane of its own below them, for values that are no prices.
   * ```ts
   * pane: 'own'
   * ```
   */
  readonly pane?: 'main' | 'own' | undefined;
  /**
   * What an own pane always shows. Without it the pane follows the values.
   * ```ts
   * range: { min: 0, max: 100 }
   * ```
   */
  readonly range?: { readonly min: number; readonly max: number } | undefined;
  /**
   * Thin lines at these values, up to 32 of them, only in an own pane.
   * ```ts
   * levels: [30, 70]
   * ```
   */
  readonly levels?: readonly number[] | undefined;
  /**
   * How many digits the values of an own pane have.
   * ```ts
   * decimals: 1
   * ```
   */
  readonly decimals?: number | undefined;
  /**
   * What it draws, up to 32 of them. The function for a bar returns a value for each name here.
   * ```ts
   * plots: { average: { type: 'line', color: 'line' } }
   * ```
   */
  readonly plots: P;
  /**
   * Areas between two plots, below the lines, up to 32 of them.
   * ```ts
   * fills: [{ between: ['upper', 'lower'], color: 'area' }]
   * ```
   */
  readonly fills?: readonly ScriptFill<keyof P & string, ColorsOf<D>, NumbersOf<D>>[] | undefined;
  /**
   * For a value that counts from the very first bar, as `total()` does, the highest price of all time, or something that happens
   * less than once in some thousand bars. Then all history is loaded before the script runs. Without it the chart finds out
   * by itself how many bars the script needs.
   * ```ts
   * history: 'all'
   * ```
   */
  readonly history?: 'all' | undefined;
  /**
   * A rule between inputs: returns what is wrong, or null. The form shows the text.
   * ```ts
   * validate: ({ fast, slow }) => (fast < slow ? null : 'Fast has to be below Slow')
   * ```
   */
  validate?(inputs: Given<D>): string | null;
  /**
   * Runs once, before the first bar. What it returns runs once for every bar, the oldest first, and gives a value for each plot.
   * ```ts
   * start({ length }) {
   *   const average = ema(length)
   *   return (bar) => ({ average: average(bar.close) })
   * }
   * ```
   * `{ value, color: 'up' }` in place of a number gives this bar another color, and a mark gets a text or `{ text, color }`.
   */
  start(
    inputs: Given<D>,
    market: ScriptMarket,
  ): (bar: ScriptBar) => {
    readonly [N in keyof P]: P[N] extends { type: 'mark' } ? MarkValue<ColorsOf<D>> : PlotValue<ColorsOf<D>>;
  };
}
/**
 * A whole script. It is the default export of its file.
 * ```ts
 * export default script({
 *   name: 'Average',
 *   inputs: { length: { type: 'integer', label: 'Length', default: 20, min: 1 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } },
 *   plots: { average: { type: 'line', color: 'line' } },
 *   start({ length }) {
 *     const average = ema(length)
 *     return (bar) => ({ average: average(bar.close) })
 *   },
 * })
 * ```
 */
export declare function script<
  const D extends InputDefinitions,
  const P extends { readonly [N in keyof P]: ScriptPlot<ColorsOf<D>, NumbersOf<D>> },
>(definition: Script<D, P>): Script<D, P>;
