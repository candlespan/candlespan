import { expect, test, vi } from 'vitest';
import { checkAnswer } from '../../../src/indicators/answer.ts';
import { startRun, type RunEnd } from '../../../src/indicators/later-run.ts';
import type { LaterIndicator, LaterRequest } from '../../../src/indicators/later.ts';
import { fakeLater, windowSum } from '../../helpers/fake-later.ts';
import { barsOf } from '../../helpers/indicator-chart.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

/** Promises settle, no time passes. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

const request: LaterRequest = {
  bars: barsOf([10, 11, 12, 13, 14]),
  inputs: { length: 3, width: 1.5 },
  complete: true,
  symbol: {} as never,
  interval: '1m',
};

function start(study: LaterIndicator, changes: Partial<LaterRequest> = {}) {
  const clock = new FakeClock();
  const done = vi.fn<(end: RunEnd) => void>();
  return { clock, done, end: startRun(study, { ...request, ...changes }, clock, done) };
}

/** What `run` does, whatever its type says. */
const running = (run: (request: LaterRequest, signal: AbortSignal) => unknown) =>
  fakeLater({ run: run as LaterIndicator['run'] }).study;

test('one call, with the request and a signal, and one answer that is checked', async () => {
  const { study, calls } = fakeLater();
  const { clock, done } = start(study);
  expect(calls.map((call) => [call.request, call.signal.aborted])).toEqual([[request, false]]);
  await settled();
  expect(done).not.toHaveBeenCalled();
  calls[0]!.answer();
  await settled();
  const answer = checkAnswer(
    windowSum(request),
    { bars: 5, known: 0, complete: true },
    { inputs: {}, plots: { value: { type: 'columns' } } },
  );
  expect(done.mock.calls).toEqual([[{ answer }]]);
  expect(clock.waiting).toBe(0);
});

test('done never comes before run has returned, also for a study that answers at once and is no promise', async () => {
  const problem = { type: 'problem', problem: { text: 'No trades' }, again: 'bars' };
  const atOnce: ((request: LaterRequest) => unknown)[] = [
    () => problem,
    () => ({ then: (resolve: (answer: unknown) => void) => resolve(problem) }),
    () => {
      throw new Error('down');
    },
  ];
  for (const run of atOnce) {
    const { clock, done } = start(running(run));
    expect(done).not.toHaveBeenCalled();
    await settled();
    expect(done).toHaveBeenCalledOnce();
    expect(clock.waiting).toBe(0);
  }
});

test('a throw, a rejection, a rejection with undefined', async () => {
  const reason = new Error('down');
  const thrown = () => {
    throw reason;
  };
  for (const [run, failure] of [
    [thrown, reason],
    [() => Promise.reject(reason), reason],
    [() => Promise.reject(undefined), undefined],
  ] as const) {
    const { clock, done } = start(running(run));
    await settled();
    expect(done.mock.calls).toStrictEqual([[{ failure, refused: false }]]);
    expect((done.mock.calls[0]![0] as { failure: unknown }).failure).toBe(failure);
    expect(clock.waiting).toBe(0);
  }
});

test('a refused answer is a failure with the reason, and only it has refused: true', async () => {
  const { study, calls } = fakeLater();
  const { clock, done } = start(study);
  calls[0]!.answer({ type: 'values', values: { value: [1, 2] }, warmup: 0 });
  await settled();
  const failure = new RangeError('the plot "value" has 2 values for 5 bars from bar 0 on');
  expect(done.mock.calls).toEqual([[{ failure, refused: true }]]);
  expect(clock.waiting).toBe(0);
});

test('an answer is checked against what was sent, also when the study writes into its request', async () => {
  const more = { type: 'more', bars: 6 };
  const values = { type: 'values', values: { value: [13, 14] }, from: 3, warmup: 0 };
  const cases: [answer: unknown, changes: Partial<LaterRequest>, end: object][] = [
    [more, { complete: false }, { answer: more }],
    [more, {}, { refused: true }],
    [values, { known: 3 }, { answer: { type: 'values', from: 3 } }],
    [values, {}, { refused: true }],
  ];
  for (const [answer, changes, end] of cases) {
    const { done } = start(
      running((request) => {
        Object.assign(request, { bars: [], known: 5, complete: !request.complete });
        return answer;
      }),
      changes,
    );
    await settled();
    expect(done.mock.calls).toMatchObject([[end]]);
  }
});

test('60 s: the signal aborts and the failure is "No answer within 60 s"; an answer at 61 s changes nothing', async () => {
  const { study, calls } = fakeLater();
  const { clock, done, end } = start(study);
  clock.advance(59_999);
  expect([calls[0]!.signal.aborted, done.mock.calls.length]).toEqual([false, 0]);
  clock.advance(1);
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(done.mock.calls).toEqual([[{ failure: new Error('No answer within 60 s'), refused: false }]]);
  expect(clock.waiting).toBe(0);
  clock.advance(1000);
  calls[0]!.answer();
  await settled();
  end();
  expect(done).toHaveBeenCalledOnce();
});

test('ended before the answer: no done, the signal has aborted, no timer', async () => {
  for (const last of ['answer', 'fail'] as const) {
    const { study, calls } = fakeLater();
    const { clock, done, end } = start(study);
    end();
    expect([calls[0]!.signal.aborted, clock.waiting]).toEqual([true, 0]);
    end();
    calls[0]![last](undefined);
    clock.advance(61_000);
    await settled();
    expect(done).not.toHaveBeenCalled();
  }
});

test('ended after the answer was sent, before it is told: no done', async () => {
  const { study, calls } = fakeLater();
  const { done, end } = start(study);
  calls[0]!.answer();
  end();
  await settled();
  expect(done).not.toHaveBeenCalled();
});

test('ended by what the study does when its signal aborts, or while its answer is read: no done', async () => {
  const silent = start(running((_, signal) => new Promise(() => signal.addEventListener('abort', () => silent.end()))));
  silent.clock.advance(60_000);
  const reading = start(
    running(() => ({
      get type() {
        return (reading.end(), 'more');
      },
      bars: 6,
    })),
    { complete: false },
  );
  await settled();
  expect([silent.done.mock.calls, reading.done.mock.calls]).toEqual([[], []]);
});

test('the end after an answer or a failure aborts the signal, for what the study still has open, and tells nothing more', async () => {
  for (const last of ['answer', 'fail'] as const) {
    const { study, calls } = fakeLater();
    const { done, end } = start(study);
    calls[0]![last](undefined);
    await settled();
    expect(calls[0]!.signal.aborted).toBe(false);
    end();
    expect(calls[0]!.signal.aborted).toBe(true);
    await settled();
    expect(done).toHaveBeenCalledOnce();
  }
});
