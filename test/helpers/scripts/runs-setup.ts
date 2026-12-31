import { vi } from 'vitest';
import { Runs, type RunsAround } from '../../../src/scripts/runs.ts';
import type { ScriptRequest } from '../../../src/scripts/types.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../bars.ts';
import { FakeClock } from '../fake-clock.ts';
import { FakeFrames, type FakeFrame } from './fake-frame.ts';
import { fakeChannel } from './fake-port.ts';

const URL = 'https://broker.example/sandbox.html';
const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'America/New_York', intervals: [] };
export const barsOf = (count: number): Bar[] => Array.from({ length: count }, (_, i) => bar(i * 60_000, 100 + i));
export const NEVER = 'no answer';
export const problem = (text: string, more: object = {}) => ({
  type: 'problem',
  problem: { text },
  line: null,
  again: 'press',
  ...more,
});
export const TOO_SLOW = problem('stopped, too slow');
export const NOT_AVAILABLE = problem('scripts are not available');

/** `Runs` with an iframe and a clock of the test. `hello` starts the first iframe with a run and lets it say hello. */
export function runsSetup() {
  const clock = new FakeClock();
  const frames = new FakeFrames();
  const statuses: string[] = [];
  const report = vi.fn<RunsAround['report']>();
  const runs = new Runs(URL, {
    clock,
    visible: () => true,
    limit: () => 1000,
    openFrame: frames.open,
    channel: fakeChannel,
    report,
    changed: (status) => void statuses.push(status),
  });
  const run = (changes: Partial<ScriptRequest> = {}, code = 'A') => {
    const abort = new AbortController();
    const request: ScriptRequest = {
      id: 'script:a',
      version: 1,
      bars: barsOf(5),
      complete: true,
      symbol,
      interval: '1m',
      inputs: {},
      ...changes,
    };
    const answered = runs.run(request, { code }, abort.signal);
    let end: unknown = NEVER;
    answered.then(
      (answer) => (end = answer),
      (error: Error) => (end = error.message),
    );
    /** The answer, the message of an error, or `NEVER`. */
    const answer = async () => {
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
      return end;
    };
    return { answer, abort };
  };
  const frame = (): FakeFrame => frames.opened.at(-1)!;
  /** The newest Worker with this code, ready. */
  const worker = (code = 'A') =>
    frame()
      .started.filter((each) => each.code === code)
      .at(-1)!;
  const errors = () => report.mock.calls.map(([{ message }]) => message);
  return { clock, frames, frame, statuses, report, errors, runs, run, worker };
}

/** One value per bar. */
export const valuesOf = (count: number) => ({ value: new Float64Array(count).fill(7) });
export const answerOf = (count: number) => ({ type: 'values', values: valuesOf(count), from: 0, warmup: 0 });
