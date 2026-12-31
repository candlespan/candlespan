import { guard, type Guard } from '../run/guard.ts';
import { RUN_TEXTS } from '../run/problem.ts';
import { reach } from '../run/reach.ts';
import { answerFrom } from '../run/row.ts';
import { usesOf } from '../run/uses.ts';
import { walk, type RunnableProgram } from '../run/walk.ts';
import { MOST_DEFINITION, type FromWorker, type Problem, type RunOrder } from '../scripts/messages.ts';
import { Series } from './series.ts';

/** What our part takes of the global object of a Worker. */
export interface WorkerGlobal {
  readonly origin: string;
  postMessage(message: null): void;
  setTimeout(run: () => void, milliseconds: number): unknown;
  onmessage: ((event: { readonly ports: readonly MessagePort[] }) => void) | null;
}

function textIsCode(): boolean {
  try {
    // oxlint-disable-next-line typescript/no-implied-eval -- it only asks whether the browser would allow it
    Function('');
    return true;
  } catch {
    return false;
  }
}

/** Why no program may start here, or null. After it the global object is sealed. */
function flawOf({ origin }: WorkerGlobal, seal: () => void): string | null {
  if (origin !== 'null') {
    return `its origin is "${origin}"`;
  }
  // Only before the sealing, after it this throws everywhere.
  if (textIsCode()) {
    return 'a text becomes code, so the policy of the file does not count';
  }
  try {
    seal();
    return null;
  } catch (cause) {
    return String((cause as Error).message);
  }
}

/** Takes orders from the page, one after the other, and answers them. */
function workFor(port: MessagePort, program: RunnableProgram, first: number, later: (run: () => void) => void): void {
  const all = new Map<string, Series>();
  // Before the program runs for the first time.
  const uses = usesOf(String(program));

  /** Walks, and gives back what answers later. */
  const startOn = (order: RunOrder, series: Series): (() => void) => {
    const { run, inputs, market, describe, known, complete = true, last, warmup } = order;
    const bars = series.take(order);
    const fail = (problem: Problem, forGood?: boolean) =>
      port.postMessage({ is: 'problem', run, problem, ...(forGood && { forGood }) } satisfies FromWorker);
    const guards: Guard[] = [];
    const reached = reach(
      (from) => {
        const rules = guard(first);
        guards.push(rules);
        port.postMessage({ is: 'begins', run } satisfies FromWorker);
        return walk(program, bars, { inputs, market, describe }, first, rules, from);
      },
      bars,
      uses,
      { complete: complete || inputs === null, last, warmup },
    );
    return () => {
      if ('problem' in reached) {
        return fail(reached.problem);
      }
      // In a promise, after the walk.
      const broken = guards.map((rules) => rules.broken()).find((each) => each);
      if (broken) {
        return fail(broken);
      }
      if ('more' in reached) {
        return port.postMessage({ is: 'more', run, bars: reached.more } satisfies FromWorker);
      }
      const { values, definition, cut } = reached;
      // With another beginning it is no other answer to the same question.
      if (!series.same(JSON.stringify([inputs, market, cut]), values)) {
        return fail({ text: RUN_TEXTS.again, line: null }, true);
      }
      // Copies, because the series keeps the whole ones.
      const lists = answerFrom(values, known);
      // The page refuses one that is cut, and never gets hundreds of MB of it.
      const about = definition?.slice(0, MOST_DEFINITION + 1);
      port.postMessage(
        { is: 'values', run, values: lists, definition: about, warmup: reached.warmup } satisfies FromWorker,
        Object.values(lists).flatMap((list) => {
          const numbers = 'colors' in list ? list.values : list;
          return numbers instanceof Float64Array ? [numbers.buffer] : [];
        }),
      );
    };
  };

  port.onmessage = ({ data }) => {
    const order = data as RunOrder;
    for (const name of order.gone) {
      all.delete(name);
    }
    const series = all.get(order.series) ?? new Series();
    // We do not have what the page thinks. Without "begins" it ends this Worker, and sends all of it to another one.
    if (series.length < order.from) {
      return;
    }
    all.set(order.series, series);
    // In a task of its own, after everything that the script has left behind: a loop that a promise starts holds it back.
    later(startOn(order, series));
  };
}

/**
 * All that our part does. It puts the function `candlespan` on the global object, which the text of the Worker calls with the
 * program. The sealing comes in, so a test can leave it out.
 */
export function startPart(global: WorkerGlobal, seal: (global: object) => void): void {
  // Before the sealing takes them away.
  const say = global.postMessage.bind(global);
  const wait = global.setTimeout.bind(global);
  const start = (first: number, program: RunnableProgram) => {
    Reflect.deleteProperty(global, 'candlespan');
    let flaw: string | null = null;
    let hasPort = false;
    // It comes after this task, and then nobody can set it any more.
    global.onmessage = ({ ports: [port] }) => {
      if (hasPort || !port) {
        return;
      }
      hasPort = true;
      if (flaw === null) {
        workFor(port, program, first, (run) => void wait(run, 0));
      }
      port.postMessage((flaw === null ? { is: 'ready' } : { is: 'unsafe', why: flaw }) satisfies FromWorker);
    };
    flaw = flawOf(global, () => seal(global));
    // The iframe gives the address of this Worker back.
    say(null);
  };
  Object.defineProperty(global, 'candlespan', { configurable: true, value: start });
}
