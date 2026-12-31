import { checkInputs, english } from '../definition.ts';
import type { ShownText } from '../indicators/later.ts';
import { importLine } from '../run/imports.ts';
import { calendarOf } from '../run/calendar.ts';
import { problemOf, RUN_TEXTS } from '../run/problem.ts';
import { answerFrom } from '../run/row.ts';
import { scriptBar } from '../run/script-bar.ts';
import { walk, type RunnableProgram } from '../run/walk.ts';
import { programFrom } from '../scripts/program-from.ts';
import type { Program } from '../scripts/types.ts';
import type { Bar, Interval, SymbolInfo } from '../types.ts';

export type { Program, ScriptId, StoredScript } from '../scripts/types.ts';
export type { Bar, Interval, SymbolInfo } from '../types.ts';

export interface ScriptRun {
  readonly symbol: SymbolInfo;
  readonly interval: Interval;
  /** The oldest first. One without `closed` is closed if another one follows. */
  readonly bars: readonly Bar[];
  /** Without the colors. One that is missing takes its default. */
  readonly inputs?: Readonly<Record<string, number | string | boolean>> | undefined;
}

export type ScriptRunAnswer =
  | {
      readonly type: 'values';
      /** By plot, one for each bar, null for none. A mark has texts. */
      readonly values: Readonly<Record<string, readonly (number | null)[] | readonly (string | null)[]>>;
      /** The names of the colors, only of a plot that has given one of its own to a bar. null is that of the plot. */
      readonly colors: Readonly<Record<string, readonly (string | null)[]>>;
      /** What the script says about itself, as plain data. */
      readonly definition: Program['definition'] & { readonly name: string };
    }
  /**
   * In English. `line`: in the source, null if the engine does not tell it. `ofInputs`: `validate` of the script has refused
   * the inputs, so only other ones help.
   */
  | {
      readonly type: 'problem';
      readonly problem: ShownText;
      readonly line: number | null;
      readonly ofInputs?: boolean | undefined;
    };

/** Line 1 of a program, in a stack. No file of a library is so long. */
const FIRST = 1_000_000;
/** The engine puts two lines in front of the text. */
const PADDING = '\n'.repeat(FIRST - 3);

function compiled(code: string): RunnableProgram {
  // oxlint-disable-next-line typescript/no-implied-eval -- this is the one place where the text of a script becomes code
  return Function('exports', 'require', PADDING + code) as RunnableProgram;
}

function barsOf(bars: readonly Bar[], timezone: string, interval: Interval) {
  const calendar = calendarOf(timezone, interval);
  return bars.map(({ time, open, high, low, close, volume = NaN, closed }, i) => {
    if (!(time > (bars[i - 1]?.time ?? -Infinity))) {
      throw new RangeError(`bar ${i}: its "time" has to be a number above that of the bar before`);
    }
    for (const [name, value] of Object.entries({ open, high, low, close })) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`bar ${i}: its "${name}" has to be a number`);
      }
    }
    return scriptBar(
      time,
      open,
      high,
      low,
      close,
      volume,
      closed ?? i < bars.length - 1,
      calendar(time, bars[i - 1]?.time ?? NaN),
    );
  });
}

/**
 * Runs a script over bars, for tests and tools on your own computer. It isolates NOTHING: the script can do all that its process can,
 * read files, open connections, never end. So give it only scripts that you would start as a program. For those of others there is the
 * sandbox of `@candlespan/scripts`. A mistake of the script comes as an answer. Throws for wrong bars and inputs. Experimental: until 1.0
 * every release can change it.
 */
export function runWithoutSandbox(
  { code }: Pick<Program, 'format' | 'code'>,
  { symbol, interval, bars, inputs = {} }: ScriptRun,
): ScriptRunAnswer {
  const own = barsOf(bars, symbol.timezone, interval);
  const market = { symbol: symbol.name, tickSize: symbol.tickSize, timezone: symbol.timezone, interval };
  const problem = ({ text, values }: ShownText, line: number | null = null): ScriptRunAnswer => ({
    type: 'problem',
    problem: { text: english(text, values) },
    line,
  });

  const imports = importLine(code);
  if (imports !== null) {
    return problem({ text: RUN_TEXTS.import }, imports);
  }
  let program: RunnableProgram;
  try {
    program = compiled(code);
  } catch (cause) {
    return problem(problemOf(cause, FIRST));
  }
  // Without bars it only says what it is, and so what an input that is missing has.
  const said = walk(program, [], { inputs: null, market }, FIRST);
  if ('problem' in said) {
    return problem(said.problem, said.problem.line);
  }
  const made = programFrom(said.definition!, { id: 'script:here', version: 1, code });
  if ('flaw' in made) {
    return problem(made.flaw);
  }
  const { definition } = made.program;
  const checked = checkInputs({ ...definition, id: 'script:here', name: made.name }, inputs, english);
  if ('errors' in checked) {
    throw new RangeError(
      Object.entries(checked.errors)
        .map(([name, reason]) => `inputs: "${name}": ${reason}`)
        .join(', '),
    );
  }
  const withoutColors = Object.entries(checked.values).filter(([name]) => definition.inputs[name]!.type !== 'color');

  const walked = walk(program, own, { inputs: Object.fromEntries(withoutColors), market }, FIRST);
  if ('problem' in walked) {
    const { line, ofInputs } = walked.problem;
    return { ...problem(walked.problem, line), ...(ofInputs && { ofInputs }) };
  }
  const values: Record<string, (number | null)[] | (string | null)[]> = {};
  const colors: Record<string, (string | null)[]> = {};
  for (const [name, given] of Object.entries(answerFrom(walked.values))) {
    const list = 'colors' in given ? given.values : given;
    if ('colors' in given) {
      colors[name] = given.colors;
    }
    values[name] = Array.isArray(list) ? list : Array.from(list, (value) => (Number.isNaN(value) ? null : value));
  }
  // Without what is undefined in it, as it is stored.
  return { type: 'values', values, colors, definition: { name: made.name, ...JSON.parse(JSON.stringify(definition)) } };
}
