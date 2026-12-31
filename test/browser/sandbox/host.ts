// Speaks with a sandbox file by our messages alone, without src/scripts/.
import type { FromFrame, FromWorker, Problem, RunOrder, ToFrame } from '../../../src/scripts/messages.ts';
import type { Bar } from '../../../src/types.ts';

type Opened = 'hello' | 'refused' | 'unusable: origin' | 'unusable: worker' | 'silent';
type Started = { worker: number; ready: true } | { unsafe: string } | { unreadable: Problem | null };
type Ran = { values: Record<string, (number | null)[]> } | { problem: Problem } | { ended: number };

interface RunOptions {
  /** The Worker has the first bars from a run before. */
  from?: number;
  known?: number;
  inputs?: Record<string, number>;
  /** Milliseconds from "begins". Then the Worker is ended. Default 10,000. */
  limit?: number;
}

const MOST = 2500;
let frame: HTMLIFrameElement;
let count = 0;
const ports = new Map<number, MessagePort>();
const send = (message: ToFrame, port?: MessagePort) =>
  frame.contentWindow!.postMessage(message, '*', port ? [port] : []);

/** The first message of the iframe that `read` makes something of. */
function heard<T>(read: (message: FromFrame) => T | undefined): Promise<T> {
  return new Promise((resolve) => {
    const listener = ({ source, data }: MessageEvent<FromFrame>) => {
      if (source !== frame.contentWindow) {
        return;
      }
      const result = read(data);
      if (result === undefined) {
        return;
      }
      removeEventListener('message', listener);
      resolve(result);
    };
    addEventListener('message', listener);
  });
}

const later = <T>(milliseconds: number, value: T) =>
  new Promise<T>((resolve) => void setTimeout(resolve, milliseconds, value));

const sandboxHost = {
  open(url: string, { sandbox = true } = {}): Promise<Opened> {
    frame = document.createElement('iframe');
    if (sandbox) {
      frame.setAttribute('sandbox', 'allow-scripts');
    }
    frame.hidden = true;
    const refused = new Promise<Opened>((resolve) =>
      document.addEventListener('securitypolicyviolation', () => resolve('refused'), { once: true }),
    );
    const said = heard((message): Opened | undefined =>
      message.is === 'hello' ? 'hello' : message.is === 'unusable' ? `unusable: ${message.why}` : undefined,
    );
    frame.src = url;
    document.body.append(frame);
    return Promise.race([said, refused, later<Opened>(MOST, 'silent')]);
  },

  start(code: string): Promise<Started> {
    const worker = ++count;
    const { port1, port2 } = new MessageChannel();
    ports.set(worker, port1);
    const unreadable = heard((message): Started | undefined =>
      message.is === 'unreadable' && message.worker === worker ? { unreadable: message.problem } : undefined,
    );
    const started = new Promise<Started>((resolve) => {
      port1.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.is === 'ready') {
          resolve({ worker, ready: true });
        }
        if (data.is === 'unsafe') {
          resolve({ unsafe: data.why });
        }
      };
    });
    send({ candlespan: 1, is: 'start', worker, code }, port2);
    return Promise.race([started, unreadable]);
  },

  end(worker: number): Promise<number> {
    const ended = heard((message) => (message.is === 'ended' && message.worker === worker ? worker : undefined));
    send({ candlespan: 1, is: 'end', worker });
    return ended;
  },

  run(
    worker: number,
    bars: readonly Bar[],
    { from = 0, known = 0, inputs = {}, limit = 10_000 }: RunOptions = {},
  ): Promise<Ran> {
    const port = ports.get(worker)!;
    const run = ++count;
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      port.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (!('run' in data) || data.run !== run) {
          return;
        }
        if (data.is === 'begins') {
          timer = setTimeout(() => void sandboxHost.end(worker).then((ended) => resolve({ ended })), limit);
        } else {
          clearTimeout(timer);
        }
        if (data.is === 'problem') {
          resolve({ problem: data.problem });
        }
        if (data.is !== 'values') {
          return;
        }
        const lists = Object.entries(data.values).map(([name, list]) => [
          name,
          Array.from(list as Float64Array, (value) => (Number.isNaN(value) ? null : value)),
        ]);
        resolve({ values: Object.fromEntries(lists) as Record<string, (number | null)[]> });
      };
      const own = bars.slice(from);
      const columns = (['time', 'open', 'high', 'low', 'close', 'volume'] as const).map((name) =>
        Float64Array.from(own, (bar) => bar[name] ?? NaN),
      );
      port.postMessage({
        run,
        series: 'A',
        gone: [],
        from,
        columns,
        closed: bars.at(-1)!.closed === true,
        inputs,
        known,
        last: false,
        warmup: null,
        market: { symbol: 'ACME', tickSize: 0.01, timezone: 'America/New_York', interval: '1m' },
      } satisfies RunOrder);
    });
  },

  /** Always the same ones, a minute apart. */
  bars(length: number): Bar[] {
    let seed = 7;
    let close = 100;
    return Array.from({ length }, (_, i) => {
      seed = (seed * 16_807) % 2_147_483_647;
      const open = close;
      close += seed / 2_147_483_647 - 0.5;
      return {
        time: i * 60_000,
        open,
        high: Math.max(open, close) + 0.1,
        low: Math.min(open, close) - 0.1,
        close,
        volume: seed % 1000,
      };
    });
  },
};

declare global {
  interface Window {
    sandboxHost: typeof sandboxHost;
  }
}
window.sandboxHost = sandboxHost;
