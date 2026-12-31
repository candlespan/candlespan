import { walk } from '../../../src/run/walk.ts';
import type { Runner, ScriptRequest, ScriptText } from '../../../src/scripts/types.ts';
import { calendarOf } from '../../../src/run/calendar.ts';
import { scriptBar } from '../../../src/run/script-bar.ts';
import { compiled } from '../../../src/sandbox/compiled.ts';
import { compile, FIRST } from './program.ts';

/** Really compiles and runs a script, as the sandbox does, but in Node and without a wall: only for sources of a test. */
export class RealRunner implements Runner {
  readonly requests: ScriptRequest[] = [];
  readonly stopped: string[] = [];

  async run(request: ScriptRequest, given: ScriptText): Promise<unknown> {
    this.requests.push(request);
    const made = 'code' in given ? given : compiled(given.source);
    if ('problem' in made) {
      return {
        type: 'problem',
        problem: made.problem,
        line: made.problem.line,
        column: made.problem.column,
        again: 'bars',
      };
    }
    const { code } = made;
    const { bars, isTrial, describe, inputs, symbol, interval } = request;
    const calendar = calendarOf(symbol.timezone, interval);
    const own = bars.map(({ time, open, high, low, close, volume }, i) =>
      scriptBar(time, open, high, low, close, volume ?? NaN, true, calendar(time, bars[i - 1]?.time ?? NaN)),
    );
    const market = { symbol: symbol.name, tickSize: symbol.tickSize, timezone: symbol.timezone, interval };
    const walked = walk(
      compile(code),
      own,
      { inputs: isTrial ? null : (inputs as Record<string, number>), market, describe },
      FIRST,
    );
    if ('values' in walked) {
      return {
        type: 'values',
        values: walked.values,
        ...(walked.definition !== undefined && { definition: walked.definition, code }),
        warmup: 0,
      };
    }
    const { text, values, line } = walked.problem;
    return { type: 'problem', problem: { text, values }, line, again: 'bars' };
  }

  stop(id: string, version?: number): void {
    this.stopped.push(`${id} ${version}`);
  }
}
