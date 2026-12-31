import { describe, expect, test, vi } from 'vitest';
import { pendingRun, ScriptWorker, type WorkerAround } from '../../../src/scripts/script-worker.ts';
import type { ScriptRequest, ScriptText } from '../../../src/scripts/types.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { fakeChannel, FakeWorker } from '../../helpers/scripts/fake-port.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'America/New_York', intervals: [] };
const barsOf = (count: number): Bar[] => Array.from({ length: count }, (_, i) => bar(i * 60_000, 100 + i));
const requestOf = (changes: Partial<ScriptRequest> = {}): ScriptRequest => ({
  id: 'script:a',
  version: 3,
  bars: barsOf(5),
  complete: true,
  symbol,
  interval: '1m',
  inputs: { length: 20 },
  ...changes,
});
const tooSlow = (bars: number) => ({ is: 'too slow', bars });
const NEVER = 'no answer';

function setup({ isReady = true, limit = 1000, text = { code: 'A' } as ScriptText } = {}) {
  const clock = new FakeClock();
  const { port1, port2 } = fakeChannel();
  const page = { limit };
  const over = vi.fn<WorkerAround['over']>();
  const worker = new ScriptWorker(port1, { clock, visible: () => true, limit: () => page.limit, over }, text);
  const says = new FakeWorker(port2);
  if (isReady) {
    says.ready();
  }
  /** Starts a run with so many bars. `end` is what came of it: an answer, an error, or neither yet. */
  const add = (changes: Partial<ScriptRequest> = {}) => {
    const abort = new AbortController();
    const { run, answered } = pendingRun(requestOf(changes), abort.signal);
    const end = () =>
      Promise.race([
        answered.catch((cause: unknown) => cause),
        Promise.resolve()
          .then(() => {})
          .then(() => NEVER),
      ]);
    answered.catch(() => {});
    worker.add(run);
    return { run, abort, end };
  };
  const isClosed = () => (port1 as unknown as { isClosed: boolean }).isClosed;
  return { clock, page, over, worker, says, add, isClosed };
}

const valuesOf = (...numbers: number[]) => ({ quick: Float64Array.from(numbers) });
const answerWith = (values: object, from = 0, warmup = 0) => ({ type: 'values', values, from, warmup });

test('nothing is sent before ready', () => {
  const { says, add } = setup({ isReady: false });
  add();
  expect(says.orders).toEqual([]);
  says.ready();
  says.ready();
  expect(says.orders).toHaveLength(1);
});

test('two runs: the second order after the first answer', async () => {
  const { says, add } = setup();
  const [first, second] = [add(), add({ inputs: { length: 50 } })];
  expect(says.orders.map(({ run }) => run)).toEqual([1]);
  says.begins(1);
  says.values(1, valuesOf(1, 2, 3, 4, 5));
  expect(await first.end()).toEqual(answerWith(valuesOf(1, 2, 3, 4, 5)));
  expect(says.orders.map(({ run, inputs }) => [run, inputs])).toEqual([
    [1, { length: 20 }],
    [2, { length: 50 }],
  ]);
  expect(await second.end()).toBe(NEVER);
});

test('an order, and the next one after a new price has one bar', () => {
  const { says, add } = setup();
  add();
  says.values(1, valuesOf(1));
  add({ bars: [...barsOf(4), { ...bar(240_000, 200), volume: 7, closed: true }], known: 4 });
  const market = { symbol: 'ACME', tickSize: 0.01, timezone: 'America/New_York', interval: '1m' };
  const common = { series: '["A1","America/New_York","1m",0]', gone: [], inputs: { length: 20 }, market };
  expect(says.orders).toMatchObject([
    { ...common, run: 1, from: 0, closed: false, known: 0 },
    { ...common, run: 2, from: 4, closed: true, known: 4 },
  ]);
  expect(says.orders.map(({ columns }) => columns.map(({ length }) => length))).toEqual([
    [5, 5, 5, 5, 5, 5],
    [1, 1, 1, 1, 1, 1],
  ]);
  expect(says.orders[1]!.columns.map(([first]) => first)).toEqual([240_000, 200, 200, 200, 200, 7]);
});

test('values with known 3, a problem with a line, a problem without one', async () => {
  const { says, add } = setup();
  const runs = [add({ known: 3 }), add(), add()];
  says.values(1, valuesOf(4, 5));
  says.problem(2, { text: 'line {n}', values: { n: 5 }, line: 7 });
  says.problem(3, { text: 'no price', line: null });
  const problem = (text: string, line: number | null, values?: object) => ({
    type: 'problem',
    problem: { text, values },
    line,
    again: 'bars',
  });
  expect(await Promise.all(runs.map(({ end }) => end()))).toEqual([
    answerWith(valuesOf(4, 5), 3),
    problem('line {n}', 7, { n: 5 }),
    problem('no price', null),
  ]);
});

test('a rule between inputs is broken: only other inputs lead to the next run, and until then the form says it', async () => {
  const { says, add } = setup();
  const { end } = add();
  says.problem(1, { text: 'Fast has to be below Slow', line: null, ofInputs: true });
  expect(await end()).toMatchObject({ problem: { text: 'Fast has to be below Slow' }, again: 'change' });
});

test('how much of history is there, and what was measured before, go with the order. The answer has what was measured, or that more is needed', async () => {
  const { says, add } = setup();
  const runs = [add({ complete: false }), add({ complete: false, last: true, warmup: 300 })];
  says.values(1, valuesOf(1), 40);
  says.say({ is: 'more', run: 2, bars: 7000 });
  expect(says.orders).toMatchObject([
    { complete: false, last: false, warmup: null },
    { complete: false, last: true, warmup: 300 },
  ]);
  expect(await Promise.all(runs.map(({ end }) => end()))).toEqual([
    answerWith(valuesOf(1), 0, 40),
    { type: 'more', bars: 7000 },
  ]);
});

test('two requests with other first bars are two series, so none sends the bars of the other again', () => {
  const { says, add } = setup();
  for (const bars of [barsOf(5), barsOf(5).slice(1), barsOf(5)]) {
    add({ bars });
    says.values(says.orders.length, valuesOf(1));
  }
  expect(says.orders.map(({ from }) => from)).toEqual([0, 0, 5]);
});

test('garbage of ten kinds, and 10,000 answers with another `run`: nothing changes, and the right answer after them counts', async () => {
  const { says, add, over, clock } = setup();
  const { end } = add();
  says.begins(1);
  const traps = new Proxy(
    {},
    {
      get() {
        throw new Error('no');
      },
    },
  );
  for (const garbage of [
    null,
    5,
    'x',
    [],
    {},
    { is: 'x' },
    traps,
    { is: 'values', run: 1 },
    { is: 'problem', run: 1 },
    { is: 'ready' },
  ]) {
    says.say(garbage);
  }
  for (let run = 2; run < 10_000; run++) {
    says.values(run, valuesOf(0));
  }
  says.unsafe('too late');
  clock.advance(999);
  expect([await end(), over.mock.calls.length]).toEqual([NEVER, 0]);
  says.values(1, valuesOf(1));
  expect(await end()).toEqual(answerWith(valuesOf(1)));
});

describe('aborted', () => {
  test('while it waits: never sent', async () => {
    const { says, add } = setup();
    const [, second] = [add(), add({ known: 1 }), add({ known: 2 })];
    second.abort.abort(new Error('gone'));
    expect(await second.end()).toEqual(new Error('gone'));
    says.values(1, valuesOf(1));
    expect(says.orders.map(({ known }) => known)).toEqual([0, 2]);
  });

  test('on its way: the promise ends, its answer is dropped, and its clock goes on', async () => {
    const { says, add, over, clock } = setup();
    const first = add();
    says.begins(1);
    first.abort.abort(new Error('gone'));
    expect(await first.end()).toEqual(new Error('gone'));
    const second = add({ bars: barsOf(2) });
    expect(says.orders).toHaveLength(1);
    clock.advance(1000);
    // Nobody waits for the first one, but it was too slow all the same.
    expect(over.mock.calls).toEqual([[tooSlow(5), [second.run], []]]);
  });

  test('before it was added: nothing', () => {
    const { says, add, worker } = setup();
    const abort = AbortSignal.abort(new Error('gone'));
    const { run, answered } = pendingRun(requestOf(), abort);
    answered.catch(() => {});
    worker.add(run);
    add();
    expect(says.orders).toHaveLength(1);
  });
});

describe('over', () => {
  test('too slow: 1000 ms from "begins" and not from the order. Waiting runs with as many bars are slow too, one with fewer is left', async () => {
    const { says, add, over, clock, isClosed } = setup();
    const [first, more, same, fewer] = [add(), add({ bars: barsOf(9) }), add(), add({ bars: barsOf(4) })];
    clock.advance(5000);
    // Each walk of a run has all of the time, up to 17 of them.
    for (let walk = 0; walk < 17; walk++) {
      clock.advance(900);
      says.begins(1);
    }
    clock.advance(600);
    says.begins(1);
    clock.advance(399);
    expect(over).not.toHaveBeenCalled();
    clock.advance(1);
    expect(over.mock.calls).toEqual([[tooSlow(5), [fewer.run], [first.run, more.run, same.run]]]);
    expect([isClosed(), clock.waiting]).toEqual([true, 0]);
    says.values(1, valuesOf(1));
    expect(await Promise.all([first, more, same, fewer].map(({ end }) => end()))).toEqual([NEVER, NEVER, NEVER, NEVER]);
  });

  test('limit changed to 300: counts for the next run', () => {
    const { says, add, over, page, clock } = setup();
    add();
    says.begins(1);
    page.limit = 300;
    add();
    clock.advance(900);
    says.values(1, valuesOf(1));
    says.begins(2);
    clock.advance(299);
    expect(over).not.toHaveBeenCalled();
    clock.advance(1);
    expect(over).toHaveBeenCalledTimes(1);
  });

  test('no "begins" for 10 s: a failure, silent, and the others are left', async () => {
    const { add, over, clock } = setup();
    const [first, second] = [add(), add()];
    clock.advance(9999);
    expect(over).not.toHaveBeenCalled();
    clock.advance(1);
    expect(await first.end()).toEqual(new Error('scripts: our part of the sandbox took longer than 10 s'));
    expect(over.mock.calls).toEqual([[{ is: 'silent' }, [second.run], []]]);
  });

  test('no "ready" for 10 s: too slow, all of them', () => {
    const { add, over, clock } = setup({ isReady: false });
    const [first, second] = [add(), add({ bars: barsOf(1) })];
    clock.advance(10_000);
    expect(over.mock.calls).toEqual([[tooSlow(0), [], [first.run, second.run]]]);
  });

  test('unsafe: all are left', () => {
    const { add, over, says, clock } = setup({ isReady: false });
    const { run } = add();
    says.unsafe('Function works');
    expect(over.mock.calls).toEqual([[{ is: 'unsafe', why: 'Function works' }, [run], []]]);
    expect(clock.waiting).toBe(0);
  });
});

test.each([
  ['with a line', { text: 'Unexpected token', line: 4 }, 'Unexpected token', 4],
  ['without one', null, 'cannot be read, look for a name that is declared twice or a bracket', null],
])('unreadable %s, also for a run that comes later', async (_, problem, text, line) => {
  const { add, worker, says, clock } = setup({ isReady: false });
  const first = add();
  worker.unreadable(problem);
  const second = add();
  const answer = { type: 'problem', problem: { text, values: undefined }, line, again: 'bars' };
  expect([await first.end(), await second.end()]).toEqual([answer, answer]);
  expect([says.orders.length, clock.waiting]).toEqual([0, 0]);
  expect(worker.idleSince).toBe(0);
});

test('idleSince: null from the first run to the last answer, then the time of it', () => {
  const { add, worker, says, clock } = setup();
  expect(worker.idleSince).toBe(0);
  const seen: (number | null)[] = [];
  const step = (run: () => void) => {
    clock.advance(10);
    run();
    seen.push(worker.idleSince);
  };
  add();
  const waits = add();
  step(() => says.values(1, valuesOf(1)));
  step(() => says.problem(2, { text: 'x', line: null }));
  step(() => {});
  step(() => void add());
  step(() => says.values(3, valuesOf(1)));
  expect(seen).toEqual([null, 20, 20, null, 50]);
  expect(waits.run.signal.aborted).toBe(false);
});

test('idleSince: the only one that waits for the start is taken back', () => {
  const { add, worker, clock } = setup({ isReady: false });
  const { abort } = add();
  clock.advance(10);
  abort.abort();
  expect(worker.idleSince).toBe(10);
});

test('close in each state: no timer, a closed port, and every run without an answer comes back once', async () => {
  for (const state of ['starting', 'sent', 'begun', 'unreadable'] as const) {
    const { add, worker, says, clock, over, isClosed } = setup({ isReady: state === 'sent' || state === 'begun' });
    const runs = [add(), add()];
    if (state === 'begun') {
      says.begins(1);
    }
    if (state === 'unreadable') {
      worker.unreadable(null);
    }
    expect(worker.close()).toEqual(state === 'unreadable' ? [] : runs.map(({ run }) => run));
    expect(worker.close()).toEqual([]);
    says.ready();
    says.values(1, valuesOf(1));
    clock.advance(20_000);
    expect([clock.waiting, isClosed(), over.mock.calls.length]).toEqual([0, true, 0]);
    if (state !== 'unreadable') {
      expect(await runs[0]!.end()).toBe(NEVER);
    }
  }
});

test('a source: no order goes out before the page has the code that was made of it, and a trial gives that code', async () => {
  for (const isLate of [false, true]) {
    const { worker, says, add } = setup({ isReady: false, text: { source: 'const a: number = 1' } });
    const { end } = add({ isTrial: true });
    // Two channels: nothing says which of them arrives first.
    const [first, second] = isLate
      ? [() => says.ready(), () => worker.compiled('B')]
      : [() => worker.compiled('B'), () => says.ready()];
    first();
    expect(says.orders).toHaveLength(0);
    second();
    expect(says.orders).toHaveLength(1);
    says.begins(1);
    says.say({ is: 'values', run: 1, values: valuesOf(1), definition: '{}', warmup: 0 });
    expect(await end()).toMatchObject({ definition: '{}', code: 'B' });
  }
});
