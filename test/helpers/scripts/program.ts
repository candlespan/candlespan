// A script as it reaches a run: JavaScript in a function, far below the lines of our own files.
import { compileFunction } from 'node:vm';
import { calendarOf } from '../../../src/run/calendar.ts';
import { scriptBar, type ScriptBar } from '../../../src/run/script-bar.ts';
import type { Lists } from '../../../src/run/row.ts';
import { walk, type RunnableProgram, type Walked } from '../../../src/run/walk.ts';
import { randomSource } from '../markets.ts';

/** Line 1 of a program, in a stack. */
export const FIRST = 1_000_000;

export const compile = (code: string) =>
  compileFunction(code, ['exports', 'require'], { lineOffset: FIRST - 1 }) as RunnableProgram;

/** As sucrase writes a script. `start` begins on line 2. */
export const scriptOf = (start: string, plots = '{ value: { type: "line" } }') =>
  compile(`"use strict";Object.defineProperty(exports, "__esModule", {value: true});var _script = require('@candlespan/scripts/sdk');
exports. default = _script.script.call(void 0, { plots: ${plots}, ${start} })`);

export const CALENDAR = calendarOf('America/New_York', '1m');

/** Of a market that nobody has seen. All are closed but for the last one. */
export function scriptBars(count: number): ScriptBar[] {
  const random = randomSource(1);
  let close = 100;
  return Array.from({ length: count }, (_, i) => {
    const open = close;
    close += random() - 0.5;
    return scriptBar(
      i,
      open,
      Math.max(open, close) + random(),
      Math.min(open, close) - random(),
      close,
      random(),
      i < count - 1,
      CALENDAR(i, i - 1),
    );
  });
}

/** The values of the plot "value", which is a line. */
export function lineOf(answer: { readonly values: Lists }): Float64Array {
  const { value } = answer.values;
  if (value instanceof Float64Array) {
    return value;
  }
  throw new Error('no line');
}

export const market = { symbol: 'ACME', tickSize: 0.01, timezone: 'America/New_York', interval: '1m' };

const inputs = { length: 5 };

export const run = (program: RunnableProgram, bars: readonly ScriptBar[] = scriptBars(10)): Walked =>
  walk(program, bars, { inputs, market }, FIRST);
