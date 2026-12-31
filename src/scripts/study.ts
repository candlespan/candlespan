import type { LaterAnswer, LaterIndicator, LaterRequest, ShownText } from '../indicators/later.ts';
import { sameJson } from '../json.ts';
import { isObject } from '../tell-page.ts';
import { translate } from '../text.ts';
import type { CrashNote } from './crash-note.ts';
import { firstOf, inPlace, LEAST, Measured } from './history.ts';
import { programFrom } from './program-from.ts';
import { runningText } from './running-text.ts';
import { BLOCKED, texts, TOO_MUCH_HISTORY } from './texts.ts';
import type { Program, Runner, ScriptAnswer, ScriptError, ScriptId, StoredScript } from './types.ts';

/** `blocked` only makes it another object, so that every chart asks again. */
export interface StudyOptions {
  readonly lag: number;
  readonly bars: number;
  readonly runs: 'close' | 'price';
  readonly blocked: boolean;
  /** As the lists show it, if another script has the same name. */
  readonly name?: string | undefined;
}

export interface StudyAround {
  readonly runner: Runner;
  readonly crashNote: CrashNote;
  /** Asked before each run: a chart can still have the study of a script that has left the list. */
  isBlocked(id: ScriptId): boolean;
  tell(error: ScriptError, versionId: string): void;
}

const problem = (text: string, again: 'bars' | 'press', values?: ShownText['values']): ScriptAnswer => ({
  type: 'problem',
  problem: { text, values },
  again,
  line: null,
});

/** With these the program may not have started: `tooSlow` is also what a run gets that only waited. */
const notRun: unknown[] = [texts.unavailable, texts.tooSlow, texts.blocked];

/** What is missing of history, or null. How much a script needs is found out by its first run, over so many bars that it can be. */
function historyOf({ bars, complete }: LaterRequest, history: 'all' | undefined, most: number): ScriptAnswer | null {
  const count = bars.length;
  if (history === 'all') {
    if (count > most || (count === most && !complete)) {
      return TOO_MUCH_HISTORY;
    }
    return complete ? null : { type: 'more', bars: most };
  }
  return complete || count >= LEAST ? null : { type: 'more', bars: LEAST };
}

/** What a runner says about a script, or null for every answer without a readable problem: the chart checks all of them. */
function problemOf(answer: unknown) {
  try {
    const { type, problem, line, again } = answer as { [Name in 'type' | 'problem' | 'line' | 'again']: unknown };
    if (type !== 'problem') {
      return null;
    }
    const { text, values = {} } = problem as { text: unknown; values?: unknown };
    if (typeof text !== 'string' || !isObject(values)) {
      return null;
    }
    const copy = { ...values } as Record<string, string | number>;
    if (!Object.values(copy).every((value) => ['string', 'number'].includes(typeof value))) {
      return null;
    }
    return {
      text,
      values: copy,
      line: Number.isInteger(line) && (line as number) >= 1 ? (line as number) : null,
      again,
    };
  } catch {
    return null;
  }
}

/** What shows this script on a chart. The same object is never changed: other options, another study. */
export function studyOf(
  script: StoredScript & { readonly program: Program },
  options: StudyOptions,
  around: StudyAround,
): LaterIndicator<ScriptId> {
  const { id, author, versionId, program } = script;
  const { name = script.name } = options;
  const { runner, crashNote } = around;
  const { history, ...definition } = program.definition;
  const source = runningText(script);
  const text = source === null ? { code: program.code } : { source };
  /** The runner has not heard of it yet: older bars had to be loaded first. */
  let isPressed = false;
  const measured = new Measured();
  /** A trader reads the text and gets the stored defaults, labels and lines. So the first values wait until both say the same. */
  let isSame = 'code' in text;

  /** null: they do, or this is no answer with values. */
  function otherText(answer: unknown): ScriptAnswer | null {
    if (isSame || Object(answer).type !== 'values') {
      return null;
    }
    const said = programFrom(String((answer as ScriptAnswer).definition), {
      id,
      version: program.version,
      code: program.code,
    });
    isSame = 'program' in said && sameJson(said.program.definition, program.definition);
    return isSame ? null : { type: 'problem', problem: { text: texts.otherText }, again: 'press', line: null };
  }

  /** The newest bars that it may get, and what is known of it. `placed`: its answer, for all bars of the chart. */
  function part(request: LaterRequest) {
    const { bars, inputs, symbol, interval } = request;
    const first = firstOf(bars.length, options.bars);
    const own = first ? bars.slice(first) : bars;
    const complete = request.complete && first === 0;
    const last = bars.length >= options.bars;
    const key = JSON.stringify([symbol.id, symbol.tickSize, symbol.timezone, interval, inputs, own[0]?.time]);
    const warmup = request.pressed ? undefined : measured.get(key, own.length);
    const asked = {
      ...request,
      bars: own,
      complete,
      ...(first && { known: 0 }),
      ...(last && { last }),
      ...(warmup !== undefined && { warmup }),
    };
    const placed = (answer: unknown): unknown => {
      const {
        type,
        bars: more,
        warmup,
        values,
      } = Object(answer) as { readonly [Name in 'type' | 'bars' | 'warmup' | 'values']?: unknown };
      if (type === 'more' && typeof more === 'number') {
        return last ? TOO_MUCH_HISTORY : { type, bars: Math.min(more, options.bars) };
      }
      if (type !== 'values' || !Number.isInteger(warmup)) {
        return answer;
      }
      if (!complete) {
        measured.set(key, own.length, warmup as number);
      }
      return first
        ? {
            ...(answer as object),
            values: inPlace(values, first, bars.length),
            from: 0,
            warmup: first + (warmup as number),
          }
        : answer;
    };
    return { asked, placed };
  }

  function read(answer: unknown, { symbol, interval }: LaterRequest): unknown {
    const found = problemOf(answer);
    if (!found) {
      return answer;
    }
    const { text, values, line, again } = found;
    // That one is no mistake of a trader.
    if (text !== texts.unavailable) {
      const english = translate(undefined, text, values);
      around.tell({ id, version: program.version, line, text: english, symbol: symbol.name, interval }, versionId);
    }
    if (line === null) {
      return answer;
    }
    const inLine = texts.inLine.replace('{problem}', () => text);
    return { type: 'problem', problem: { text: inLine, values: { ...values, line } }, line, again };
  }

  return {
    ...definition,
    id,
    name,
    credit: author === undefined ? { text: texts.script } : { text: texts.scriptBy, values: { author } },
    lag: options.lag,
    runs: options.runs,
    async run(request, signal) {
      const bars = request.bars.length;
      if (around.isBlocked(id)) {
        return BLOCKED;
      }
      if (request.pressed) {
        isPressed = true;
        crashNote.forget(versionId);
      }
      if (crashNote.has(versionId)) {
        return problem(texts.crashed, 'press', { script: name });
      }
      const missing = historyOf(request, history, options.bars);
      if (missing) {
        return missing;
      }
      const ends = crashNote.begins(versionId, bars);
      let ran = false;
      try {
        // The note is a store of the page, and its `onError` can block this one.
        if (around.isBlocked(id)) {
          return BLOCKED;
        }
        const pressed = isPressed && { pressed: true };
        isPressed = false;
        const { asked, placed } = part(request);
        const answer = await runner.run(
          { ...asked, ...pressed, ...(!isSame && { describe: true }), id, version: program.version },
          text,
          signal,
        );
        ran = !notRun.includes(problemOf(answer)?.text);
        return placed(read(otherText(answer) ?? answer, request)) as LaterAnswer;
      } finally {
        ends(ran);
      }
    },
  };
}

/** One mistake once: for the same version, line and text only the first one goes on. */
export function onceEach(tell: (error: ScriptError) => void): (error: ScriptError, versionId: string) => void {
  const told = new Set<string>();
  return (error, versionId) => {
    const key = JSON.stringify([versionId, error.line, error.text]);
    if (told.has(key)) {
      return;
    }
    told.add(key);
    tell(error);
  };
}
