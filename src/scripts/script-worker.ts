import type { Clock } from '../clock.ts';
import { isObject } from '../tell-page.ts';
import type { FromWorker, PlotValues, Problem, RunOrder } from './messages.ts';
import { countTime } from './run-time.ts';
import { columnsOf, Tape } from './tape.ts';
import { texts } from './texts.ts';
import type { ScriptAnswer, ScriptRequest, ScriptText } from './types.ts';

/** For what is ours and no line of a trader: until the Worker is ready, and from an order until it begins. */
const OURS = 10_000;

/** A run walks over the bars so often at most, to find out how far back the script sees. */
const MOST_WALKS = 17;

/** A run without an answer. It can be handed on to another Worker. */
export interface PendingRun {
  readonly request: ScriptRequest;
  readonly signal: AbortSignal;
  answer(answer: ScriptAnswer): void;
  fail(error: Error): void;
}

export function pendingRun(
  request: ScriptRequest,
  signal: AbortSignal,
): { readonly run: PendingRun; readonly answered: Promise<ScriptAnswer> } {
  let run!: PendingRun;
  const answered = new Promise<ScriptAnswer>((answer, fail) => {
    run = { request, signal, answer, fail };
    const abort = () => fail(signal.reason as Error);
    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }
  });
  return { run, answered };
}

/** `bars`: of the run that took too long, also when nobody waits for its answer any more. 0: the program does not even start. */
export type WhyOver =
  | { readonly is: 'too slow'; readonly bars: number }
  | { readonly is: 'silent' }
  | { readonly is: 'unsafe'; readonly why: string }
  /** The answer to every run of this program, also of the next Worker. */
  | { readonly is: 'caught'; readonly answer: ScriptAnswer };

export interface WorkerAround {
  readonly clock: Clock;
  readonly visible: () => boolean;
  /** `limits.run`, read for each run. */
  readonly limit: () => number;
  /**
   * It cannot go on. Its Worker has to be ended, and `left` needs another one. `slow` have no answer yet: whether they were
   * too slow or the iframe has died is not known here. Called at most once.
   */
  readonly over: (why: WhyOver, left: readonly PendingRun[], slow: readonly PendingRun[]) => void;
}

/** What a Worker says, or null for what is no message of ours. The program in it cannot be trusted with the port either. */
function read(message: unknown): FromWorker | null {
  try {
    if (!isObject(message)) {
      return null;
    }
    const { is, run, why, values, definition, warmup, bars, problem, forGood } = message as {
      readonly [
        Name in 'is' | 'run' | 'why' | 'values' | 'definition' | 'warmup' | 'bars' | 'problem' | 'forGood'
      ]?: unknown;
    };
    if (is === 'ready') {
      return { is };
    }
    if (is === 'unsafe') {
      return { is, why: String(why) };
    }
    if (typeof run !== 'number') {
      return null;
    }
    if (is === 'begins') {
      return { is, run };
    }
    // A list as long as the memory of a Worker costs it nothing to send, and the page dearly to read by name.
    if (is === 'values' && isObject(values) && !ArrayBuffer.isView(values)) {
      // The chart refuses a wrong number.
      return {
        is,
        run,
        values: values as Record<string, PlotValues>,
        definition: typeof definition === 'string' ? definition : undefined,
        warmup: warmup as number,
      };
    }
    if (is === 'more') {
      return { is, run, bars: bars as number };
    }
    if (is !== 'problem' || !isObject(problem)) {
      return null;
    }
    const { text, values: words, line, ofInputs } = problem as Problem;
    return { is, run, problem: { text, values: words, line, ofInputs }, forGood: forGood === true };
  } catch {
    return null;
  }
}

const answerOf = ({ text, values, line, column, ofInputs }: Problem): ScriptAnswer => ({
  type: 'problem',
  problem: { text, values },
  line,
  column,
  again: ofInputs ? 'change' : 'bars',
});

/** One version of a script in its Worker: one run at a time, in their order. */
export class ScriptWorker {
  private state: 'starting' | 'ready' | 'unreadable' | 'over' = 'starting';
  private waiting: PendingRun[] = [];
  /** On its way, also when nobody waits for its answer any more: its loop has to be stopped too. */
  private current: { readonly run: PendingRun; readonly order: number; readonly known: number; walks: number } | null =
    null;
  private orders = 0;
  private readonly tape = new Tape();
  private endTime: () => void;
  private idle: number | null;
  private unread: ScriptAnswer | undefined;
  private code: string | null;

  constructor(
    private readonly port: MessagePort,
    private readonly around: WorkerAround,
    text: ScriptText,
  ) {
    this.code = 'code' in text ? text.code : null;
    this.idle = around.clock.now();
    port.onmessage = ({ data }) => this.hear(read(data));
    // The engine hangs over the text of the program.
    this.endTime = this.count(OURS, () => this.stop({ is: 'too slow', bars: 0 }, () => true));
  }

  /** Since when it has nothing to do. null: it has. */
  get idleSince(): number | null {
    return this.idle;
  }

  add(run: PendingRun): void {
    if (this.unread) {
      return run.answer(this.unread);
    }
    if (run.signal.aborted) {
      return;
    }
    this.waiting.push(run);
    this.idle = null;
    run.signal.addEventListener('abort', () => this.drop(run), { once: true });
    this.next();
  }

  /** What the iframe has made of the source. It can arrive after the first word of the Worker that runs it. */
  compiled(code: string): void {
    this.code ??= code;
    this.next();
  }

  /** The browser cannot read the program. Every run gets that, now and later. */
  unreadable(problem: Problem | null): void {
    if (this.state !== 'starting') {
      return;
    }
    this.unread = answerOf(problem ?? { text: texts.unreadableProgram, line: null });
    const runs = this.end('unreadable');
    for (const run of runs) {
      run.answer(this.unread);
    }
  }

  /** Leaves no timer and no open port, and gives back the runs that have no answer. */
  close(): readonly PendingRun[] {
    return this.end('over');
  }

  private end(state: 'unreadable' | 'over'): PendingRun[] {
    const runs = [...(this.current ? [this.current.run] : []), ...this.waiting].filter(({ signal }) => !signal.aborted);
    this.state = state;
    this.current = null;
    this.waiting = [];
    this.idle ??= this.around.clock.now();
    this.endTime();
    this.port.onmessage = null;
    this.port.close();
    return runs;
  }

  private stop(why: WhyOver, isSlow: (run: PendingRun) => boolean): void {
    const runs = this.end('over');
    this.around.over(
      why,
      runs.filter((run) => !isSlow(run)),
      runs.filter(isSlow),
    );
  }

  private count(limit: number, over: () => void): () => void {
    return countTime(this.around.clock, this.around.visible, limit, over);
  }

  private drop(run: PendingRun): void {
    this.waiting = this.waiting.filter((each) => each !== run);
    this.rest();
  }

  private rest(): void {
    if (!this.current && !this.waiting.length) {
      this.idle ??= this.around.clock.now();
    }
  }

  private next(): void {
    if (this.state !== 'ready' || this.code === null || this.current) {
      return;
    }
    const run = this.waiting.shift();
    if (!run) {
      return this.rest();
    }
    const {
      bars,
      symbol,
      interval,
      inputs,
      isTrial,
      describe,
      known = 0,
      complete,
      last = false,
      warmup = null,
    } = run.request;
    // Two charts can have loaded from different bars on, and would send each other's again with every price.
    const series = JSON.stringify([symbol.id, symbol.timezone, interval, bars[0]?.time]);
    const { from, gone } = this.tape.next(series, bars, this.around.clock.now());
    const columns = columnsOf(bars, from);
    const order: RunOrder = {
      run: ++this.orders,
      series,
      gone,
      from,
      columns,
      known,
      complete,
      last,
      warmup,
      describe,
      closed: bars.at(-1)?.closed === true,
      // Without colors, so all of them are numbers.
      inputs: isTrial ? null : (inputs as RunOrder['inputs']),
      market: { symbol: symbol.name, tickSize: symbol.tickSize, timezone: symbol.timezone, interval },
    };
    this.current = { run, order: this.orders, known, walks: 0 };
    this.endTime = this.count(OURS, () => {
      run.fail(new Error('scripts: our part of the sandbox took longer than 10 s'));
      this.current = null;
      this.stop({ is: 'silent' }, () => false);
    });
    this.port.postMessage(
      order,
      columns.map(({ buffer }) => buffer),
    );
  }

  private hear(message: FromWorker | null): void {
    if (!message) {
      return;
    }
    if (message.is === 'ready' || message.is === 'unsafe') {
      if (this.state !== 'starting') {
        return;
      }
      if (message.is === 'unsafe') {
        return this.stop(message, () => false);
      }
      this.state = 'ready';
      this.endTime();
      return this.next();
    }
    const { current } = this;
    if (message.run !== current?.order) {
      return;
    }
    if (message.is === 'begins') {
      if (current.walks++ >= MOST_WALKS) {
        return;
      }
      this.endTime();
      const { length } = current.run.request.bars;
      this.endTime = this.count(this.around.limit(), () =>
        this.stop({ is: 'too slow', bars: length }, (run) => run === current.run || run.request.bars.length >= length),
      );
      return;
    }
    this.endTime();
    this.current = null;
    const { run, known } = current;
    const answer: ScriptAnswer =
      message.is === 'problem'
        ? answerOf(message.problem)
        : message.is === 'more'
          ? { type: 'more', bars: message.bars }
          : {
              type: 'values',
              values: message.values,
              from: known,
              warmup: message.warmup,
              ...(message.definition !== undefined && { definition: message.definition, code: this.code! }),
            };
    run.answer(answer);
    if (message.is === 'problem' && message.forGood) {
      this.stop({ is: 'caught', answer }, () => false);
    } else {
      this.next();
    }
  }
}
