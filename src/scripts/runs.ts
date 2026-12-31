import { isObject } from '../tell-page.ts';
import type { OpenedFrame, OpenFrame } from './frame.ts';
import { FORMATS, MESSAGES, type FromFrame } from './messages.ts';
import { countTime } from './run-time.ts';
import { pendingRun, ScriptWorker, type PendingRun, type WhyOver, type WorkerAround } from './script-worker.ts';
import { TOO_SLOW, UNAVAILABLE } from './texts.ts';
import type { Runner, ScriptAnswer, ScriptId, ScriptRequest, ScriptText } from './types.ts';

/** Milliseconds: until the iframe has spoken, until it has ended a Worker, and until a run tries an iframe again that did not start. */
const HELLO = 10_000;
const ENDED = 2000;
const TRY_AGAIN = 60_000;
/** How long a Worker without a run stays, and the iframe without a Worker. */
const WORKER_RESTS = 60_000;
const FRAME_RESTS = 10_000;

export type SandboxStatus = 'not started' | 'starting' | 'ready' | 'unavailable';

export interface RunsAround extends Pick<WorkerAround, 'clock' | 'visible' | 'limit'> {
  readonly openFrame: OpenFrame;
  readonly channel: () => Pick<MessageChannel, 'port1' | 'port2'>;
  readonly changed: (status: SandboxStatus) => void;
  readonly report: (error: Error) => void;
}

/** A run without an answer, and what it runs. */
interface Job {
  readonly run: PendingRun;
  readonly text: ScriptText;
}

interface Started {
  readonly worker: number;
  readonly id: ScriptId;
  readonly version: number;
  readonly text: ScriptText;
  readonly script: ScriptWorker;
}

/** A run that took too long, and over how many bars. */
interface Stop {
  readonly key: string;
  readonly bars: number;
}

/** A Worker that the iframe has to end. `slow` get their answer with its "ended". */
interface Ending {
  slow: readonly Job[];
  stop: Stop | null;
  readonly endTime: () => void;
}

/** With the text: two devices can both make a version 4. */
const keyOf = ({ run: { request }, text }: Job) =>
  JSON.stringify([request.id, request.version, 'code' in text]) + ('code' in text ? text.code : text.source);
const has = (list: unknown, wanted: number) => Array.isArray(list) && list.includes(wanted);

/** All Workers, in one iframe that is opened for the first run. */
export class Runs implements Runner {
  private state: SandboxStatus = 'not started';
  private frame: OpenedFrame | null = null;
  /** By version and text. */
  private readonly started = new Map<string, Started>();
  /** By the number of the Worker, the oldest first. */
  private readonly ending = new Map<number, Ending>();
  /** For the iframe to say hello. */
  private waiting: Job[] = [];
  /** What took too long, over how many bars. Until a trader starts it again, no run with as many begins. */
  private readonly stopped = new Map<string, number>();
  /** What gave other values each time. For good: with the next symbol it would show what it has kept of this one. */
  private readonly caught = new Map<string, ScriptAnswer>();
  /** They were in an iframe that has died. */
  private readonly survivors = new WeakSet<PendingRun>();
  private readonly reported = new Set<string>();
  private workers = 0;
  private failedAt = 0;
  private emptySince: number | null = null;
  private isDestroyed = false;
  private endHello = () => {};
  private endRest = () => {};

  constructor(
    private readonly url: string,
    private readonly around: RunsAround,
  ) {}

  get status(): SandboxStatus {
    return this.state;
  }

  run(request: ScriptRequest, text: ScriptText, signal: AbortSignal): Promise<ScriptAnswer> {
    if (this.isDestroyed) {
      return Promise.reject(new Error('scripts: used after destroy()'));
    }
    const { run, answered } = pendingRun(request, signal);
    if (!signal.aborted) {
      this.take({ run, text });
    }
    return answered;
  }

  stop(id: ScriptId, version?: number): void {
    this.stopThose((its) => its.id === id && (version === undefined || its.version === version));
  }

  /** Every version: a chart may still run an older one, and a new one is only tried so far. */
  stopAll(isMeant: (id: ScriptId) => boolean): void {
    this.stopThose(({ id }) => isMeant(id));
  }

  private stopThose(isMeant: (its: Pick<ScriptRequest, 'id' | 'version'>) => boolean): void {
    const isIts = ({ run: { request } }: Job) => isMeant(request);
    const jobs = this.waiting.filter(isIts);
    this.waiting = this.waiting.filter((job) => !isIts(job));
    for (const ending of this.ending.values()) {
      jobs.push(...ending.slow.filter(isIts));
      ending.slow = ending.slow.filter((job) => !isIts(job));
    }
    for (const { run } of jobs) {
      run.fail(new Error('scripts: stopped'));
    }
    for (const [key, started] of [...this.started]) {
      if (isMeant(started)) {
        this.end(key);
      }
    }
    this.rest();
  }

  destroy(): void {
    this.isDestroyed = true;
    this.state = 'not started';
    for (const { run } of this.close()) {
      run.fail(new Error('scripts: stopped'));
    }
  }

  private take(job: Job): void {
    const { frame, state } = this;
    const caught = this.caught.get(keyOf(job));
    if (caught) {
      return job.run.answer(caught);
    }
    if (this.isStopped(job)) {
      return job.run.answer(TOO_SLOW);
    }
    if (state === 'unavailable') {
      const isTooEarly = this.around.clock.now() - this.failedAt < TRY_AGAIN;
      if (isTooEarly && !job.run.request.pressed) {
        return job.run.answer(UNAVAILABLE);
      }
      // The page has thrown it out.
    } else if (frame && !frame.there) {
      return this.died([job]);
    } else if (state === 'ready') {
      return this.start(job);
    }
    this.waiting.push(job);
    if (state !== 'starting') {
      this.open();
    }
  }

  private isStopped(job: Job): boolean {
    const { bars, pressed } = job.run.request;
    const key = keyOf(job);
    if (pressed) {
      this.stopped.delete(key);
      for (const ending of this.ending.values()) {
        if (ending.stop?.key === key) {
          ending.stop = null;
        }
      }
    }
    return bars.length >= (this.stopped.get(key) ?? Infinity);
  }

  private open(): void {
    this.frame?.remove();
    this.endHello = countTime(this.around.clock, this.around.visible, HELLO, () =>
      this.unavailable(
        `nothing came from the sandbox at "${this.url}". Is it served there? The page has to allow it with frame-src. ` +
          'The file must not get the Content-Security-Policy of the page, X-Frame-Options or frame-ancestors. ' +
          'An isolated page (COEP) needs two headers with it.',
        // It can still come.
        true,
      ),
    );
    this.frame = this.around.openFrame(
      this.url,
      (message) => this.hear(message),
      () =>
        this.unavailable(
          `the Content-Security-Policy of this page forbids the sandbox at "${this.url}". Add its address to frame-src.`,
        ),
    );
    this.tell('starting');
  }

  private hear(message: unknown): void {
    if (!isObject(message)) {
      return;
    }
    const said = message as FromFrame;
    if (said.is === 'hello') {
      // The page has moved the iframe, and it has loaded anew, without its Workers.
      if (this.state === 'ready') {
        return this.died();
      }
      const isOlder = !has(said.messages, MESSAGES) || !FORMATS.every((format) => has(said.formats, format));
      if (isOlder) {
        return this.unavailable(
          `the sandbox at "${this.url}" is older than this library. Replace it with the file of this release.`,
        );
      }
      this.endHello();
      const jobs = this.waiting;
      this.waiting = [];
      this.state = 'ready';
      for (const job of jobs) {
        this.start(job);
      }
      this.rest();
      this.tell('ready');
    } else if (said.is === 'unusable') {
      this.unavailable(
        said.why === 'origin'
          ? `the sandbox at "${this.url}" is not isolated from its page.`
          : `the sandbox at "${this.url}" may not start a Worker. The server sends a Content-Security-Policy with it that is not its own.`,
      );
    } else if (said.is === 'compiled' || said.is === 'unreadable') {
      const script = [...this.started.values()].find(({ worker }) => worker === said.worker)?.script;
      if (said.is === 'compiled') {
        script?.compiled(String(said.code));
      } else {
        script?.unreadable(typeof said.problem?.text === 'string' ? said.problem : null);
      }
    } else if (said.is === 'ended') {
      const ending = this.ending.get(said.worker);
      if (!ending) {
        return;
      }
      ending.endTime();
      this.ending.delete(said.worker);
      this.blame(ending);
      this.rest();
    }
  }

  /** In its Worker, or in a new one. */
  private start(job: Job): void {
    const { run, text } = job;
    // Its row has gone in the meantime.
    if (run.signal.aborted) {
      return;
    }
    const { id, version, bars } = run.request;
    const key = keyOf(job);
    // Whether that was its own fault is known with the "ended".
    const stopping = [...this.ending.values()].find(({ stop }) => stop?.key === key && bars.length >= stop.bars);
    if (stopping) {
      return void (stopping.slow = [...stopping.slow, job]);
    }
    let started = this.started.get(key);
    if (!started) {
      const { port1, port2 } = this.around.channel();
      const worker = ++this.workers;
      const { clock, visible, limit } = this.around;
      const script = new ScriptWorker(
        port1,
        { clock, visible, limit, over: (why, left, slow) => this.over(key, why, left, slow) },
        text,
      );
      started = { worker, id, version, text, script };
      this.started.set(key, started);
      this.frame!.send({ candlespan: MESSAGES, is: 'start', worker, ...text }, port2);
    }
    started.script.add(run);
    this.rest();
  }

  private over(key: string, why: WhyOver, left: readonly PendingRun[], slow: readonly PendingRun[]): void {
    const { text } = this.started.get(key)!;
    const jobsOf = (runs: readonly PendingRun[]) => runs.map((run) => ({ run, text }));
    if (why.is === 'unsafe') {
      this.waiting.push(...jobsOf(left));
      return this.unavailable(`the sandbox at "${this.url}" does not hold in this browser: ${why.why}`);
    }
    if (!this.frame!.there) {
      // Thrown out by the page while they ran: that is no fault of theirs.
      this.waiting.push(...jobsOf([...left, ...slow]));
      return this.died();
    }
    this.end(key, jobsOf(slow), why.is === 'too slow' ? { key, bars: why.bars } : null);
    if (why.is === 'caught') {
      this.caught.set(key, why.answer);
      for (const run of left) {
        run.answer(why.answer);
      }
    } else {
      for (const job of jobsOf(left)) {
        this.start(job);
      }
    }
    this.rest();
  }

  /** Ends the Worker of a version. The iframe has to confirm that, or it has died. */
  private end(key: string, slow: readonly Job[] = [], stop: Stop | null = null): void {
    const started = this.started.get(key);
    if (!started) {
      return;
    }
    const { worker, script } = started;
    this.started.delete(key);
    for (const run of script.close()) {
      run.fail(new Error('scripts: stopped'));
    }
    const endTime = countTime(this.around.clock, this.around.visible, ENDED, () => {
      const [[oldest, ending]] = [...this.ending] as [[number, Ending]];
      this.ending.delete(oldest);
      ending.endTime();
      // With the iframe all others in it stand still too, and those did nothing.
      this.blame(ending);
      this.died();
    });
    this.ending.set(worker, { slow, stop, endTime });
    this.frame!.send({ candlespan: MESSAGES, is: 'end', worker });
  }

  private blame({ slow, stop }: Ending): void {
    if (stop) {
      this.stopped.set(stop.key, Math.min(stop.bars, this.stopped.get(stop.key) ?? Infinity));
    }
    for (const { run } of slow) {
      run.answer(TOO_SLOW);
    }
  }

  /** Every run in it begins again in a new iframe, once. */
  private died(fresh: readonly Job[] = []): void {
    for (const job of this.close()) {
      if (this.survivors.has(job.run)) {
        job.run.fail(new Error('scripts: the sandbox has died twice'));
      } else if (!job.run.signal.aborted) {
        this.waiting.push(job);
      }
      this.survivors.add(job.run);
    }
    this.waiting.push(...fresh);
    if (this.waiting.length) {
      this.open();
    } else {
      this.tell('not started');
    }
  }

  private unavailable(why: string, keepsFrame = false): void {
    for (const { run } of this.close(keepsFrame)) {
      run.answer(UNAVAILABLE);
    }
    this.failedAt = this.around.clock.now();
    const isNew = !this.reported.has(why);
    this.reported.add(why);
    this.tell('unavailable');
    // Last: out of it the page can start the next try.
    if (isNew) {
      this.around.report(new Error(`${why} See docs/sandbox.md`));
    }
  }

  /** Leaves no Worker, no timer and no iframe, and gives back the runs without an answer. */
  private close(keepsFrame = false): Job[] {
    const jobs: Job[] = [];
    for (const { slow, endTime } of this.ending.values()) {
      endTime();
      jobs.push(...slow);
    }
    for (const { script, text } of this.started.values()) {
      jobs.push(...script.close().map((run) => ({ run, text })));
    }
    jobs.push(...this.waiting);
    this.ending.clear();
    this.started.clear();
    this.waiting = [];
    this.endHello();
    this.endRest();
    this.emptySince = null;
    if (!keepsFrame) {
      this.frame?.remove();
      this.frame = null;
    }
    return jobs;
  }

  /** Ends what has rested long enough, and looks again when the next one has. */
  private rest(): void {
    this.endRest();
    if (this.state !== 'ready') {
      return;
    }
    const now = this.around.clock.now();
    const restOf = ({ script }: Started) => (script.idleSince ?? now) + WORKER_RESTS - now;
    for (const [key, started] of this.started) {
      if (restOf(started) <= 0) {
        this.end(key);
      }
    }
    const isEmpty = !this.started.size && !this.ending.size;
    this.emptySince = isEmpty ? (this.emptySince ?? now) : null;
    const next =
      this.emptySince === null
        ? Math.min(...[...this.started.values()].map(restOf))
        : this.emptySince + FRAME_RESTS - now;
    if (next <= 0) {
      this.close();
      this.tell('not started');
    } else if (next < Infinity) {
      this.endRest = this.around.clock.after(Math.ceil(next), () => this.rest());
    }
  }

  private tell(status: SandboxStatus): void {
    this.state = status;
    // The page can destroy it out of `report`.
    if (!this.isDestroyed) {
      this.around.changed(status);
    }
  }
}
