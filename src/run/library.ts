import { ema, regression, sma, wilder, wma } from '../script/averages.ts';
import { barsAgo, crosses, crossesAbove, crossesBelow, keep } from '../script/events.ts';
import { atr, rsi, trueRange } from '../script/moves.ts';
import { change, deviation, highest, lowest, sum, swingHigh, swingLow, total } from '../script/windows.ts';

export type Made = 'length' | 'length or nothing' | 'two lengths' | 'nothing';
export type Takes = 'number' | 'two numbers' | 'bar' | 'condition' | 'condition and number';
interface Entry {
  readonly made: Made;
  readonly takes: Takes;
  /** What it is made with and what it takes is checked by the two names before it gets here. */
  readonly make: (...lengths: number[]) => (...values: never[]) => number | boolean;
}

const entry = (made: Made, takes: Takes, make: Entry['make']): Entry => ({ made, takes, make });

/** All that a script can import besides `script`. */
export const LIBRARY: Readonly<Record<string, Entry>> = {
  sma: entry('length', 'number', sma),
  ema: entry('length', 'number', ema),
  wma: entry('length', 'number', wma),
  wilder: entry('length', 'number', wilder),
  sum: entry('length', 'number', sum),
  highest: entry('length', 'number', highest),
  lowest: entry('length', 'number', lowest),
  deviation: entry('length', 'number', deviation),
  change: entry('length or nothing', 'number', change),
  regression: entry('length', 'number', regression),
  total: entry('nothing', 'number', total),
  rsi: entry('length', 'number', rsi),
  trueRange: entry('nothing', 'bar', trueRange),
  atr: entry('length', 'bar', atr),
  crosses: entry('nothing', 'two numbers', crosses),
  crossesAbove: entry('nothing', 'two numbers', crossesAbove),
  crossesBelow: entry('nothing', 'two numbers', crossesBelow),
  swingHigh: entry('two lengths', 'number', swingHigh),
  swingLow: entry('two lengths', 'number', swingLow),
  barsAgo: entry('nothing', 'condition', barsAgo),
  keep: entry('nothing', 'condition and number', keep),
};
