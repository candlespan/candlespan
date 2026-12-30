// The rest of @candlespan/scripts/sdk: what a script can call. `length` is a whole number from 1 on. What works them out stands beside this
// file, and src/run/library.ts says how each is held to its rules.
import type { ScriptBar } from './sdk.ts';

/**
 * The simple average of the last `length` values.
 * ```ts
 * const average = sma(20)            // in `start`
 * const value = average(bar.close)   // for each bar
 * ```
 */
export declare function sma(length: number): (value: number) => number;
/**
 * An average in which newer values count more. It starts with the simple average of its first `length` values.
 * ```ts
 * const average = ema(20)            // in `start`
 * const value = average(bar.close)   // for each bar
 * ```
 */
export declare function ema(length: number): (value: number) => number;
/**
 * An average of the last `length` values in which newer ones count more, in even steps.
 * ```ts
 * const average = wma(20)            // in `start`
 * const value = average(bar.close)   // for each bar
 * ```
 */
export declare function wma(length: number): (value: number) => number;
/**
 * The slow average of Welles Wilder: a new value counts 1 / `length`. It starts with the simple average of its first
 * `length` values. RSI and ATR are made with it.
 * ```ts
 * const average = wilder(14)         // in `start`
 * const value = average(bar.close)   // for each bar
 * ```
 */
export declare function wilder(length: number): (value: number) => number;
/**
 * The last `length` values added up.
 * ```ts
 * const volumeOfTen = sum(10)              // in `start`
 * const volume = volumeOfTen(bar.volume)   // for each bar
 * ```
 */
export declare function sum(length: number): (value: number) => number;
/**
 * The highest of the last `length` values, with the one of this bar.
 * ```ts
 * const top = highest(20)       // in `start`
 * const value = top(bar.high)   // for each bar
 * ```
 */
export declare function highest(length: number): (value: number) => number;
/**
 * The lowest of the last `length` values, with the one of this bar.
 * ```ts
 * const bottom = lowest(20)       // in `start`
 * const value = bottom(bar.low)   // for each bar
 * ```
 */
export declare function lowest(length: number): (value: number) => number;
/**
 * How far the last `length` values lie from their average: the standard deviation, divided by their count. 0 for a length of 1.
 * ```ts
 * const average = sma(20), spread = deviation(20)                    // in `start`
 * const upperBand = average(bar.close) + 2 * spread(bar.close)       // for each bar
 * ```
 */
export declare function deviation(length: number): (value: number) => number;
/**
 * This value minus the one `length` values before, by default 1.
 * ```ts
 * const move = change()           // in `start`
 * const value = move(bar.close)   // for each bar
 * ```
 */
export declare function change(length?: number): (value: number) => number;
/**
 * The end of the straight line that fits the last `length` values best. With a length of 1 it is the value itself.
 * ```ts
 * const line = regression(50)     // in `start`
 * const value = line(bar.close)   // for each bar
 * ```
 */
export declare function regression(length: number): (value: number) => number;
/**
 * All values so far added up. It needs `history: 'all'` in the script, or it stops: the total of a part would be wrong.
 * ```ts
 * const volume = total()             // in `start`
 * const value = volume(bar.volume)   // for each bar
 * ```
 */
export declare function total(): (value: number) => number;
/**
 * The relative strength index of Welles Wilder, 0 to 100. 100 without any fall, 50 without any move.
 * ```ts
 * const strength = rsi(14)            // in `start`
 * const value = strength(bar.close)   // for each bar
 * ```
 */
export declare function rsi(length: number): (value: number) => number;
/**
 * How far the price went in a bar, with the gap from the close before. At the first bar high - low.
 * ```ts
 * const range = trueRange()   // in `start`
 * const value = range(bar)    // for each bar: it takes the whole bar
 * ```
 */
export declare function trueRange(): (bar: ScriptBar) => number;
/**
 * How far the price goes in a bar on average: Wilder's average of `trueRange`.
 * ```ts
 * const range = atr(14)                     // in `start`
 * const stop = bar.close - 2 * range(bar)   // for each bar: it takes the whole bar
 * ```
 */
export declare function atr(length: number): (bar: ScriptBar) => number;
/**
 * True at a bar where `a` goes through `b`, up or down. A touch is no cross, and neither
 * is a difference that only comes from rounding.
 * ```ts
 * const average = ema(20), crossed = crosses()              // in `start`
 * const now = crossed(bar.close, average(bar.close))        // for each bar
 * ```
 */
export declare function crosses(): (a: number, b: number) => boolean;
/**
 * True at a bar where `a` is above `b` and was below it when the two were last different. A touch is no cross, and neither
 * is a difference that only comes from rounding.
 * ```ts
 * const average = ema(20), turnsUp = crossesAbove()         // in `start`
 * const now = turnsUp(bar.close, average(bar.close))        // for each bar
 * ```
 */
export declare function crossesAbove(): (a: number, b: number) => boolean;
/**
 * True at a bar where `a` is below `b` and was above it when the two were last different. A touch is no cross, and neither
 * is a difference that only comes from rounding.
 * ```ts
 * const average = ema(20), turnsDown = crossesBelow()       // in `start`
 * const now = turnsDown(bar.close, average(bar.close))      // for each bar
 * ```
 */
export declare function crossesBelow(): (a: number, b: number) => boolean;
/**
 * A high that stands out: the value `right` values ago, if none of the `left` ones before it is higher and all `right` ones after it are
 * lower. Of several equal highs side by side the last one counts. NaN at all other bars. It is only known `right` bars later, so give its
 * plot `back: right`, and it is drawn where it was. A missing value counts as a bar here.
 * ```ts
 * const swing = swingHigh(10, 5)                               // in `start`
 * const mark = Number.isNaN(swing(bar.high)) ? null : 'High'   // for each bar
 * ```
 */
export declare function swingHigh(left: number, right: number): (value: number) => number;
/**
 * A low that stands out: like `swingHigh`, with lower in place of higher.
 * ```ts
 * const swing = swingLow(10, 5)                              // in `start`
 * const mark = Number.isNaN(swing(bar.low)) ? null : 'Low'   // for each bar
 * ```
 */
export declare function swingLow(left: number, right: number): (value: number) => number;
/**
 * How many bars ago the condition was last true. 0 at such a bar, NaN if it never was.
 * ```ts
 * const sinceRise = barsAgo()                       // in `start`
 * const count = sinceRise(bar.close > bar.open)     // for each bar
 * ```
 */
export declare function barsAgo(): (condition: boolean) => number;
/**
 * The value at the bar where the condition was last true. At all other bars `value` does not count, so it can be NaN there.
 * If it is NaN at such a bar, this gives NaN until the next one.
 * ```ts
 * const openOfDay = keep()                          // in `start`
 * const value = openOfDay(bar.newDay, bar.open)     // for each bar
 * ```
 */
export declare function keep(): (condition: boolean, value: number) => number;
