import { importLine } from '../run/imports.ts';
import { RUN_TEXTS } from '../run/problem.ts';
import { FORMATS, MESSAGES, type FromFrame, type Problem, type ToFrame } from '../scripts/messages.ts';
import type { Compiled } from './compiled.ts';
import { workerText } from './worker-text.ts';

// The entry of what runs in the iframe. It starts and ends Workers, and no line of a trader runs here: for it a program is a text.

/** So long a Worker may take to begin. */
const PATIENCE = 2000;

interface TrustedTypes {
  createPolicy(name: string, rules: { createScriptURL(url: string): string }): { createScriptURL(url: string): string };
}

const tell = (message: FromFrame) => parent.postMessage(message, '*');

/** A rule with a name, for a server that sends `require-trusted-types-for` with this file. */
const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };
const toUrl = (url: string) => url;
let trusted = toUrl;
try {
  const rule = trustedTypes?.createPolicy('candlespan', { createScriptURL: toUrl });
  if (rule) {
    trusted = (url) => rule.createScriptURL(url);
  }
} catch {
  // Its `trusted-types` does not have our name. Then no Worker starts, and the page hears that.
}

interface Launched {
  readonly worker: Worker;
  end(): void;
}

/** Throws where a policy forbids it. After one of the two calls it is silent. */
function launch(text: string, heard: (event: MessageEvent) => void, failed: (event: ErrorEvent) => void): Launched {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  const worker = new Worker(trusted(url));
  const once =
    <E extends Event>(run: (event: E) => void) =>
    (event: E) => {
      // Or Chrome writes it into the console of the page. The others do that in any case.
      event.preventDefault();
      URL.revokeObjectURL(url);
      worker.onmessage = null;
      worker.onerror = (event) => event.preventDefault();
      run(event);
    };
  worker.onmessage = once(heard);
  worker.onerror = once(failed);
  return {
    worker,
    end() {
      worker.terminate();
      // It may never have said a word.
      URL.revokeObjectURL(url);
    },
  };
}

/** What the browser says about a program that it cannot read. Firefox and WebKit say nothing. */
function problemOf({ message, lineno }: ErrorEvent, first: number): Problem | null {
  if (!message || lineno < first) {
    return null;
  }
  return {
    text: '{problem}',
    values: { problem: message.replace(/^Uncaught /, '').slice(0, 200) },
    line: lineno - first + 1,
  };
}

function serve(): void {
  const [part, compiler] = ['worker', 'compiler'].map((id) => document.getElementById(id)!.textContent) as [
    string,
    string,
  ];
  const workers = new Map<number, Launched>();

  const unreadable = (worker: number, problem: Problem | null) => tell({ is: 'unreadable', worker, problem });

  /** The Worker that does it is ended by the page, like every other one, if it takes too long. */
  const compile = (worker: number, source: string, port: MessagePort) => {
    const done = ({ data }: MessageEvent<Compiled>) => {
      if (workers.get(worker) !== compiling) {
        return;
      }
      compiling.end();
      if ('problem' in data) {
        return unreadable(worker, data.problem);
      }
      tell({ is: 'compiled', worker, code: data.code });
      start(worker, data.code, port);
    };
    const compiling = launch(compiler, done, () => unreadable(worker, null));
    workers.set(worker, compiling);
    compiling.worker.postMessage(source);
  };

  const start = (worker: number, code: string, port: MessagePort) => {
    const line = importLine(code);
    if (line !== null) {
      return unreadable(worker, { text: RUN_TEXTS.import, line });
    }
    const label = `r${Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    const { text, first } = workerText(part, code, label);
    const started = launch(
      text,
      () => {},
      (event) => unreadable(worker, problemOf(event, first)),
    );
    workers.set(worker, started);
    // Our part takes the first one. The program begins only after that.
    started.worker.postMessage(null, [port]);
  };

  addEventListener('message', ({ source, data, ports: [port] }: MessageEvent<ToFrame>) => {
    if (source !== parent) {
      return;
    }
    if (data.is === 'start' && port) {
      if ('source' in data) {
        compile(data.worker, data.source, port);
      } else {
        start(data.worker, data.code, port);
      }
    } else if (data.is === 'end') {
      workers.get(data.worker)?.end();
      workers.delete(data.worker);
      tell({ is: 'ended', worker: data.worker });
    }
  });
}

/** Whether a Worker starts at all: afterwards a header that forbids it looks like a program that cannot be read. */
function tryWorker(done: (works: boolean) => void): void {
  let worker: Launched | undefined;
  const end = (works: boolean) => {
    clearTimeout(timer);
    worker?.end();
    done(works);
  };
  const timer = setTimeout(end, PATIENCE, false);
  try {
    worker = launch(
      'postMessage(null)',
      () => end(true),
      () => end(false),
    );
  } catch {
    end(false);
  }
}

if (origin !== 'null') {
  tell({ is: 'unusable', why: 'origin' });
} else {
  tryWorker((works) => {
    if (!works) {
      return tell({ is: 'unusable', why: 'worker' });
    }
    serve();
    tell({ is: 'hello', messages: [1, 2, 3, MESSAGES], formats: FORMATS });
  });
}
