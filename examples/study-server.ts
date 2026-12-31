// Scripts that run on a server of yours, to read and to copy: `node examples/study-server.ts`. The page has its other half in
// docs/scripts-on-your-server.md, with the list of what `runApart` has to keep a script away from. This file does not do that for you.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { LaterAnswer } from '../src/indicators.ts';
import { runWithoutSandbox, type Bar, type Program, type ScriptRun, type ScriptRunAnswer } from '../src/script/run.ts';

/** Milliseconds for one run. */
const LIMIT = 3000;
/** Bytes of a question. It has no bars in it. */
const LARGEST = 10_000;

export interface ServerScript {
  readonly id: string;
  readonly name: string;
  /** Another one with every change of the program. */
  readonly version: string;
  readonly program: Program;
}

export interface AroundScripts {
  /** Who has signed in, from the cookie or token of your site. Never what the question says. */
  userOf(request: IncomingMessage): string | null;
  /** Those that this user may run, from your own store. */
  scriptsOf(user: string): readonly ServerScript[];
  /** All closed bars of your own feed, always from the same first one, or a value would change with the page that asks. null: not for this user. */
  barsOf(user: string, symbol: string, interval: string): Pick<ScriptRun, 'symbol' | 'interval' | 'bars'> | null;
  /** Runs one script in a place of its own, and ends that place when the signal aborts. What comes back is as foreign as the script. */
  runApart(program: Program, run: ScriptRun, signal: AbortSignal): Promise<ScriptRunAnswer>;
}

interface Question {
  readonly version: string;
  readonly symbol: string;
  readonly interval: string;
  readonly inputs: ScriptRun['inputs'];
  /** The times of the first and of the last bar of the page, and the last price. */
  readonly from: number;
  readonly to: number;
  readonly close: number;
}

async function questionOf(request: IncomingMessage): Promise<Question | null> {
  let text = '';
  for await (const part of request.setEncoding('utf8') as AsyncIterable<string>) {
    if ((text += part).length > LARGEST) {
      return null;
    }
  }
  return JSON.parse(text) as Question;
}

const problem = (text: string, again: 'bars' | 'change' | 'press'): LaterAnswer => ({
  type: 'problem',
  problem: { text },
  again,
});

export function studyServer({ userOf, scriptsOf, barsOf, runApart }: AroundScripts): Server {
  /** Stopped, until the trader presses the button in the row. */
  const stopped = new Set<string>();

  const valuesFor = async (
    user: string,
    { id, version, program }: ServerScript,
    asked: Question,
    pressed: boolean,
  ): Promise<number | object> => {
    // The page has an older list.
    if (asked.version !== version) {
      return 409;
    }
    const market = barsOf(user, asked.symbol, asked.interval);
    if (!market) {
      return problem('Not for this market', 'change');
    }
    const last = market.bars.findIndex(({ time }) => time === asked.to);
    // Not there yet. The chart asks again after two seconds.
    if (last < 0) {
      return 503;
    }
    // A value for another price would be a wrong one.
    if (market.bars[last]!.close !== asked.close) {
      return problem('The server has other prices', 'bars');
    }

    const key = JSON.stringify([user, id, version]);
    if (pressed) {
      stopped.delete(key);
    }
    if (stopped.has(key)) {
      return problem('stopped, too slow', 'press');
    }
    const bars = market.bars.slice(0, last + 1).map((bar): Bar => ({ ...bar, closed: true }));
    const signal = AbortSignal.timeout(LIMIT);
    const tooSlow = new Promise<null>((resolve) => signal.addEventListener('abort', () => resolve(null)));
    const answer = await Promise.race([runApart(program, { ...market, bars, inputs: asked.inputs }, signal), tooSlow]);
    if (!answer) {
      stopped.add(key);
      return problem('stopped, too slow', 'press');
    }
    if (answer.type === 'problem') {
      // With 'change' the settings show it, and nothing is asked until the trader has set something else.
      const again = answer.ofInputs ? 'change' : 'bars';
      return { type: 'problem', problem: answer.problem, again } satisfies LaterAnswer;
    }
    // Only what the page has asked for, with the times, so that no value gets to another bar.
    const first = bars.findIndex(({ time }) => time >= asked.from);
    const part = <T>(lists: Readonly<Record<string, readonly T[]>>) =>
      Object.fromEntries(Object.entries(lists).map(([plot, list]) => [plot, list.slice(first)]));
    return {
      type: 'values',
      times: bars.slice(first).map(({ time }) => time),
      values: part<number | string | null>(answer.values),
      colors: part(answer.colors),
    };
  };

  const answerTo = async (request: IncomingMessage): Promise<number | object> => {
    const user = userOf(request);
    if (user === null) {
      return 401;
    }
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    const [, studies, id, ...more] = pathname.split('/').map(decodeURIComponent);
    if (studies !== 'studies' || more.length) {
      return 404;
    }
    const scripts = scriptsOf(user);
    // What it looks like, and never its code.
    if (request.method === 'GET' && id === undefined) {
      return scripts.map(({ id, name, version, program: { definition } }) => ({ id, name, version, definition }));
    }
    const script = scripts.find((each) => each.id === id);
    if (request.method !== 'POST' || !script) {
      return 404;
    }
    const question = await questionOf(request);
    return question ? valuesFor(user, script, question, searchParams.has('pressed')) : 413;
  };
  return createServer((request, response) => {
    void answerTo(request)
      .catch((cause: unknown) => {
        if (cause instanceof SyntaxError || cause instanceof URIError) {
          return 400;
        }
        if ((cause as NodeJS.ErrnoException).code === 'ERR_INVALID_URL') {
          return 400;
        }
        console.error(cause);
        return 500;
      })
      .then((answer) => {
        const isCode = typeof answer === 'number';
        response.writeHead(isCode ? answer : 200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        response.end(JSON.stringify(isCode ? { error: answer } : answer));
      });
  });
}

if (import.meta.main) {
  const { madeUpServerScript, madeUpBars } = await import('./made-up-server-script.ts');
  studyServer({
    userOf: () => 'ann',
    scriptsOf: () => [madeUpServerScript],
    barsOf: madeUpBars,
    // ONLY because we have written this one script ourselves: it runs in this very process, and could do all that the process can.
    runApart: async (program, run) => runWithoutSandbox(program, run),
  }).listen(4440, '127.0.0.1', () => console.log('http://127.0.0.1:4440/studies'));
}
