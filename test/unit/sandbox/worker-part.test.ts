import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RunnableProgram } from '../../../src/run/walk.ts';
import { startPart, type WorkerGlobal } from '../../../src/sandbox/worker-part.ts';
import type { RunOrder } from '../../../src/scripts/messages.ts';
import { columnsOf } from '../../../src/scripts/tape.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { compile, market } from '../../helpers/scripts/program.ts';
import { fakeChannel } from '../../helpers/scripts/fake-port.ts';

const FIRST = 1_000_000;
const bars = Array.from({ length: 5 }, (_, i) => bar(i * 60_000, 100 + i));
/** What a script keeps for its next run. Nothing is sealed here. */
const kept = globalThis as { runs?: number };

beforeEach(() => {
  kept.runs = 0;
  // As under the policy of the file. With it `compile` still works.
  vi.stubGlobal('Function', () => {
    throw new EvalError('no');
  });
});
afterEach(() => {
  delete kept.runs;
  vi.unstubAllGlobals();
});

const programOf = (rule: string, start = '') =>
  compile(`exports.default = { plots: { value: {} }, start(inputs, market) { ${start}; return (bar) => (${rule}) } }`);

function setup(program: RunnableProgram, { origin = 'null', seal = () => {} } = {}) {
  const said: unknown[] = [];
  const tasks: (() => void)[] = [];
  const posted: unknown[] = [];
  const global: WorkerGlobal = {
    origin,
    postMessage: (message) => void posted.push(message),
    setTimeout: (run) => tasks.push(run),
    onmessage: null,
  };
  startPart(global, seal);
  const { port1, port2 } = fakeChannel();
  port2.onmessage = ({ data }) => void said.push(data);
  const own = global as WorkerGlobal & { candlespan?: (first: number, program: RunnableProgram) => void };
  own.candlespan!(FIRST, program);
  global.onmessage!({ ports: [port1] });
  let run = 0;
  const send = (changes: Partial<RunOrder> & { bars?: readonly Bar[] } = {}) => {
    const { bars: all = bars, from = 0, ...more } = changes;
    port2.postMessage({
      run: ++run,
      series: 'A',
      gone: [],
      from,
      columns: columnsOf(all, from),
      closed: false,
      inputs: { length: 5 },
      market,
      known: 0,
      last: false,
      warmup: null,
      ...more,
    } satisfies RunOrder);
  };
  /** What it has said since the last call, after all tasks. */
  const answers = () => {
    for (const task of tasks.splice(0)) {
      task();
    }
    return said.splice(0);
  };
  /** The answer alone: the values, or the text of the problem. */
  const ask = (changes?: Parameters<typeof send>[0]) => {
    send(changes);
    const { values, problem } = (answers().at(-1) ?? {}) as {
      values?: Record<string, Float64Array>;
      problem?: { text: string };
    };
    return values ? [...values.value!] : problem?.text;
  };
  return { global: own, posted, said, tasks, send, answers, ask };
}

const closes = programOf('({ value: bar.close })');
const AGAIN = 'gives other values each time';

test('it is ready before anything else, and the function candlespan is gone', () => {
  const { global, posted, answers } = setup(closes);
  expect([answers(), posted, 'candlespan' in global]).toEqual([[{ is: 'ready' }], [null], false]);
});

test.each<[name: string, changes: Parameters<typeof setup>[1], isOpen: boolean, why: string]>([
  ['another origin', { origin: 'https://a.b' }, false, 'its origin is "https://a.b"'],
  ['text that becomes code', {}, true, 'a text becomes code, so the policy of the file does not count'],
  [
    'a sealing that fails',
    {
      seal: () => {
        throw new Error('sandbox: a text still becomes code');
      },
    },
    false,
    'sandbox: a text still becomes code',
  ],
])('%s: unsafe with the reason, and an order is not answered', (_, changes, isOpen, why) => {
  if (isOpen) {
    vi.stubGlobal('Function', () => () => {});
  }
  const { posted, answers, send } = setup(closes, changes);
  expect([answers(), posted]).toEqual([[{ is: 'unsafe', why }], [null]]);
  send();
  expect(answers()).toEqual([]);
});

test('the checks come before the sealing, which gets the global object', () => {
  const seal = vi.fn<(global?: object) => void>();
  const { global } = setup(closes, { seal });
  expect(seal.mock.calls).toEqual([[global]]);
  setup(closes, { seal, origin: 'https://a.b' });
  expect(seal).toHaveBeenCalledTimes(1);
});

test('begins comes before the first line of the program', () => {
  const said: unknown[][] = [];
  const it = setup(((exports) => {
    said.push([...it.said]);
    closes(exports, () => {});
  }) as RunnableProgram);
  it.send();
  expect(said).toEqual([[{ is: 'ready' }, { is: 'begins', run: 1 }]]);
});

test('the answer comes in a later task than what the program has left behind', async () => {
  const { said, send, answers, tasks } = setup(
    programOf('(Promise.resolve().then(() => globalThis.runs++), { value: bar.close })'),
  );
  answers();
  send();
  expect(said).toEqual([{ is: 'begins', run: 1 }]);
  await Promise.resolve();
  expect([kept.runs, tasks.length, said.length]).toEqual([5, 1, 1]);
  expect(answers()).toEqual([
    { is: 'begins', run: 1 },
    { is: 'values', run: 1, values: { value: Float64Array.from([100, 101, 102, 103, 104]) }, warmup: 5 },
  ]);
});

test('known 3 of 5 bars: two values', () => {
  expect(setup(closes).ask({ known: 3 })).toEqual([103, 104]);
});

const marking = (turn: string, start = '') =>
  compile(
    `exports.default = { inputs: { up: { type: 'color' } }, plots: { value: {}, turn: { type: 'mark' } }, start() { ${start}; return (bar) => ({ value: { value: bar.close, color: 'up' }, turn: ${turn} }) } }`,
  );

test('known 3 of 5 bars, with texts and colors: two of each', () => {
  const { send, answers } = setup(marking('String(bar.close)'));
  send({ known: 3 });
  expect(answers().at(-1)).toMatchObject({
    values: { value: { values: Float64Array.of(103, 104), colors: ['up', 'up'] }, turn: ['103', '104'] },
  });
});

test('a script that keeps something in its marks only is caught with its second answer too', () => {
  const { send, answers } = setup(marking('String(run)', 'const run = ++globalThis.runs'));
  send();
  send({ from: 5 });
  expect(answers().at(-1)).toMatchObject({ is: 'problem', problem: { text: AGAIN }, forGood: true });
});

test('from: 5 of 6 only the last one, from: 0 replaces all bars', () => {
  const { ask } = setup(closes);
  const more = [...bars, bar(300_000, 7)];
  expect([ask(), ask({ bars: more, from: 5 }), ask({ bars: more.slice(4) })]).toEqual([
    [100, 101, 102, 103, 104],
    [100, 101, 102, 103, 104, 7],
    [104, 7],
  ]);
});

test('a mistake has its line, a getter that throws is one too', () => {
  const { send, answers } = setup(
    compile(
      "exports.default = {\nplots: { value: {} },\nstart: () => () => ({ get value() { throw new RangeError('no') } }) }",
    ),
  );
  send();
  expect(answers()[2]).toEqual({
    is: 'problem',
    run: 1,
    problem: { text: '{problem}', values: { problem: 'RangeError: no' }, line: 3 },
  });
});

// One more with each run, at every bar.
const counting = programOf('({ value: run })', 'const run = ++globalThis.runs');

test('a script that counts its runs is caught with its second answer, for good. A mistake is not', () => {
  const { ask, send, answers } = setup(counting);
  expect(ask()).toEqual([1, 1, 1, 1, 1]);
  send({ from: 5 });
  expect(answers().at(-1)).toEqual({ is: 'problem', run: 2, problem: { text: AGAIN, line: null }, forGood: true });
});

test('a rule that a promise breaks after the walk, and catches: no values, and nothing to compare the next answer with', async () => {
  const { send, answers, ask } = setup(
    compile(`const { sma } = require('@candlespan/scripts/sdk')
      exports.default = { plots: { value: {} }, start() {
        const run = ++globalThis.runs
        if (run === 1) Promise.resolve().then(() => { try { sma(3) } catch {} })
        return () => ({ value: run })
      } }`),
  );
  answers();
  send();
  await Promise.resolve();
  expect(answers()).toMatchObject([
    { is: 'begins' },
    { is: 'problem', problem: { text: '{name}() has to be made in "start"', values: { name: 'sma' } } },
  ]);
  expect(ask({ from: 5 })).toEqual([2, 2, 2, 2, 2]);
});

test('not after another input, not after another tick size and not after older bars, if it was never caught', () => {
  const { ask } = setup(counting);
  const older = [bar(-60_000), ...bars];
  const runs = [
    ask(),
    ask({ from: 5, inputs: { length: 6 } }),
    ask({ from: 5, market: { ...market, tickSize: 1 } }),
    ask({ bars: older }),
  ];
  expect(runs.map((values) => values?.[0])).toEqual([1, 2, 3, 4]);
});

test('the newest value may change with the price', () => {
  const { ask } = setup(closes);
  ask();
  expect(ask({ from: 4, bars: [...bars.slice(0, 4), bar(240_000, 50)] })).toEqual([100, 101, 102, 103, 50]);
});

test('gone: a series is forgotten. An order from the middle of one that is not known: no "begins"', () => {
  const { ask, send, answers } = setup(closes);
  ask();
  expect(ask({ series: 'B', gone: ['A'] })).toHaveLength(5);
  send({ from: 3 });
  send({ series: 'B', from: 6, columns: columnsOf([], 0) });
  expect(answers()).toEqual([]);
});

const many = Array.from({ length: 5000 }, (_, i) => bar(i * 60_000, 100 + Math.sin(i / 7)));

test('not all of history: "begins" before each of 17 walks, one answer, and with what was measured one walk', () => {
  const { send, answers } = setup(
    programOf('({ value: mean(bar.close) })', "const mean = require('@candlespan/scripts/sdk').sma(20)"),
  );
  answers();
  send({ bars: many, complete: false });
  const said = answers() as { is: string; warmup?: number }[];
  expect(said.map(({ is }) => is)).toEqual([...Array<string>(17).fill('begins'), 'values']);
  // Twice the 19 bars that it is seen to need.
  expect(said.at(-1)!.warmup).toBe(38);
  send({ bars: many, complete: false, warmup: 38, from: 5000 });
  expect(answers()).toMatchObject([{ is: 'begins' }, { is: 'values', warmup: 38 }]);
});

test('not all of history: a script that wants more of it, and one that counts its runs', () => {
  const total = setup(programOf('({ value: sum += bar.close })', 'let sum = 0'));
  total.send({ bars: many, complete: false });
  expect(total.answers().at(-1)).toEqual({ is: 'more', run: 1, bars: 10_000 });
  const { send, answers } = setup(counting);
  send({ bars: many, complete: false });
  expect(answers().at(-1)).toEqual({ is: 'more', run: 1, bars: 10_000 });
});

test('the definition comes if the page asks for it. A very long one is cut, and then the page refuses it', () => {
  const definitionOf = (name: string, changes?: { describe: boolean }) => {
    const { send, answers } = setup(
      compile(`exports.default = { name: ${name}, plots: { value: {} }, start: () => () => ({}) }`),
    );
    send(changes);
    return (answers().at(-1) as { definition?: string }).definition;
  };
  expect(definitionOf("'Mine'")).toBeUndefined();
  expect(JSON.parse(definitionOf("'Mine'", { describe: true })!)).toMatchObject({ name: 'Mine' });
  expect(definitionOf("'x'.repeat(1e6)", { describe: true })).toHaveLength(100_001);
});

test('a rule that a promise breaks in any of the walks: no values', async () => {
  const { send, answers } = setup(
    compile(`const { sma } = require('@candlespan/scripts/sdk')
      exports.default = { plots: { value: {} }, start() {
        if (++globalThis.runs === 5) Promise.resolve().then(() => { try { sma(3) } catch {} })
        return ({ close }) => ({ value: close })
      } }`),
  );
  send({ bars: many, complete: false });
  await Promise.resolve();
  expect(answers().at(-1)).toMatchObject({ is: 'problem', problem: { text: '{name}() has to be made in "start"' } });
});
