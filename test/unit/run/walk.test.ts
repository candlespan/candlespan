import { describe, expect, test } from 'vitest';
import { exponentialAverage, simpleAverage } from '../../../src/indicators/averages.ts';
import { LIBRARY } from '../../../src/run/library.ts';
import { RUN_TEXTS } from '../../../src/run/problem.ts';
import { scriptBar } from '../../../src/run/script-bar.ts';
import { walk, type RunnableProgram, type Walked } from '../../../src/run/walk.ts';
import { CALENDAR, compile, market, run, scriptBars, scriptOf } from '../../helpers/scripts/program.ts';

const valuesOf = (walked: Walked): Record<string, number[]> => {
  if ('problem' in walked) {
    throw new Error(JSON.stringify(walked.problem));
  }
  return Object.fromEntries(Object.entries(walked.values).map(([name, list]) => [name, [...(list as Float64Array)]]));
};

/** Gives one value after the other, one per bar. */
const oneByOne = (values: string, plots?: string) =>
  scriptOf(`start() { const values = ${values}; return ({ time }) => values[time] }`, plots);

const averages = scriptOf(
  `start({ length }) {
    const quick = _script.sma.call(void 0, length), calm = _script.ema.call(void 0, 9)
    return (bar) => ({ quick: quick(bar.close), calm: calm(bar.typical) })
  }`,
  '{ quick: { type: "line" }, calm: { type: "line" } }',
);
const bars = scriptBars(100);

test('two averages over 100 bars equal ours', () => {
  expect(valuesOf(run(averages, bars))).toEqual({
    quick: simpleAverage(
      bars.map(({ close }) => close),
      5,
    ),
    calm: exponentialAverage(
      bars.map(({ typical }) => typical),
      9,
    ),
  });
});

test('a run that ends at any bar gives the value of the full run there', () => {
  const all = valuesOf(run(averages, bars));
  for (let count = 1; count <= bars.length; count++) {
    const { quick, calm } = valuesOf(run(averages, bars.slice(0, count)));
    expect([quick, calm]).toEqual([all.quick!.slice(0, count), all.calm!.slice(0, count)]);
  }
});

test('a run that ends at any bar gives the texts and colors of the full run there', () => {
  const crossing = scriptOf(
    `inputs: { up: { type: 'color' } }, start() {
      const quick = _script.ema.call(void 0, 3), calm = _script.ema.call(void 0, 9)
      let before = NaN
      return ({ close }) => {
        const above = quick(close) - calm(close)
        const turn = before < 0 && above > 0 ? 'Up' : null
        before = above
        return { value: { value: close, color: above > 0 ? 'up' : null }, turn }
      }
    }`,
    '{ value: { type: "line" }, turn: { type: "mark" } }',
  );
  const listsOf = (count: number) =>
    (run(crossing, bars.slice(0, count)) as Extract<Walked, { values: unknown }>).values;
  const all = listsOf(bars.length);
  expect(Object.keys(all)).toEqual(['value', 'value\ncolors', 'turn']);
  expect(all.turn).toContain('Up');
  for (let count = 1; count < bars.length; count++) {
    const { turn, 'value\ncolors': colors = Array(count).fill(null) } = listsOf(count);
    expect([turn, colors]).toEqual([all.turn!.slice(0, count), all['value\ncolors']!.slice(0, count)]);
  }
});

test('a bar has all its prices, and is frozen', () => {
  const bar = scriptBar(60_000, 10, 16, 8, 12, 500, true, CALENDAR(60_000, 0));
  const prices = { open: 10, high: 16, low: 8, close: 12, median: 12, typical: 12, mean: 11.5 };
  expect(bar).toEqual({ time: 60_000, ...prices, ...CALENDAR(60_000, 0), volume: 500, closed: true });
  expect(Object.isFrozen(bar)).toBe(true);
});

describe('what counts as a value', () => {
  const none = [
    'NaN',
    'Infinity',
    '-Infinity',
    'null',
    'undefined',
    '"5"',
    'true',
    '5n',
    '{}',
    'new Number(5)',
    '() => 1',
    'Symbol()',
  ];
  test.each([...none.map((value) => [value, NaN] as const), ['0', 0], ['-0', -0], ['7.5', 7.5]] as const)(
    '%s',
    (value, expected) => {
      expect(valuesOf(run(oneByOne(`[{ value: ${value} }]`), bars.slice(0, 1)))).toEqual({ value: [expected] });
    },
  );

  test('1 / 0 at bar 3 leaves a gap at bar 3 only, and so does a missing name', () => {
    const program = scriptOf('start() { return ({ time }) => time === 4 ? {} : { value: 1 / (time - 3) } }');
    expect(valuesOf(run(program, bars.slice(0, 6)))).toEqual({ value: [1 / -3, 1 / -2, -1, NaN, NaN, 1 / 2] });
  });

  test('a row that is no object', () => {
    // A text and a function have a length.
    const rows = oneByOne('[undefined, null, 5, "text", (a, b) => 1, true]', '{ length: {}, value: {} }');
    const noValues = Array(6).fill(NaN);
    expect(valuesOf(run(rows, bars.slice(0, 6)))).toEqual({ length: noValues, value: noValues });
  });

  test('a getter in the row is read once', () => {
    const program = scriptOf('start() { let reads = 0; return () => ({ get value() { return ++reads } }) }');
    expect(valuesOf(run(program, bars.slice(0, 3)))).toEqual({ value: [1, 2, 3] });
  });
});

describe('what is no script', () => {
  const problem = (text: keyof typeof RUN_TEXTS, line: number | null = null) => ({
    problem: { text: RUN_TEXTS[text], line },
  });
  const start = 'start() { return () => ({}) }';

  test.each([
    ['"start" gives nothing', 'exports.default = { plots: {}, start() {} }', 'rule'],
    ['"start" gives a row', 'exports.default = { plots: {}, start() { return {} } }', 'rule'],
    ['no default', '', 'script'],
    ['null', 'exports.default = null', 'script'],
    ['a function', 'exports.default = () => 1', 'script'],
    ['no plots', `exports.default = { ${start} }`, 'script'],
    ['a text as plots', `exports.default = { plots: 'a', ${start} }`, 'script'],
    ['no start', 'exports.default = { plots: {} }', 'script'],
  ] as const)('%s', (_, code, text) => {
    expect(run(compile(code))).toEqual(problem(text));
  });

  test('another module, also if the script goes on without it', () => {
    expect(run(compile("\nrequire('fs')"))).toEqual(problem('import', 2));
    expect(run(compile(`try { require('fs') } catch {}\nexports.default = { plots: {}, ${start} }`))).toEqual(
      problem('import', 1),
    );
  });

  test('40 plots: the first 32', () => {
    const plots = Array.from({ length: 40 }, (_, i) => `p${i}: {}`);
    const names = Object.keys(valuesOf(run(oneByOne('[]', `{ ${plots.join()} }`))));
    expect(names).toEqual(Array.from({ length: 32 }, (_, i) => `p${i}`));
  });
});

test('an error in "start", in the rule at bar 7, in a row, in the body of the program: its line and no values', () => {
  const failed = (line: number) => ({
    problem: {
      text: '{problem}',
      values: { problem: "TypeError: Cannot read properties of null (reading 'x')" },
      line,
    },
  });
  expect(run(scriptOf('start() {\n null.x }'))).toEqual(failed(3));
  expect(run(scriptOf('start() { return ({ time }) => {\n\n if (time === 7) null.x; return { value: 1 } } }'))).toEqual(
    failed(4),
  );
  expect(run(scriptOf('start() { return () => ({\n get value() { return null.x } }) }'))).toEqual(failed(3));
  expect(run(compile('null.x'))).toEqual(failed(1));
});

test('an error is no missing call', () => {
  const program = scriptOf(`start() {
    const average = _script.ema.call(void 0, 2)
    return (bar) => {
      if (bar.time === 3) throw 'own'
      return { value: average(bar.close) }
  } }`);
  expect(run(program)).toEqual({ problem: { text: '{problem}', values: { problem: 'own' }, line: null } });
});

test('inputs, market, bars and the library cannot be changed', () => {
  const changes = [
    'inputs.length = 1',
    'inputs.other = 1',
    'market.symbol = "a"',
    'market.other = 1',
    'bar.close = 1',
    'bar.other = 1',
    '_script.sma = 1',
    '_script.other = 1',
    '_script.sma.other = 1',
    '_script.script.other = 1',
  ];
  const program = scriptOf(`start(inputs, market) {
    const changes = [${changes.map((change) => `(bar) => { ${change} }`)}]
    return (bar) => {
      try { changes[bar.time](bar) } catch (error) { return { value: error instanceof TypeError ? 1 : 2 } }
  } }`);
  expect(valuesOf(run(program, bars.slice(0, changes.length)))).toEqual({ value: changes.map(() => 1) });
});

test('nothing that a program can reach is there again in the next run', () => {
  const seen: unknown[][] = [];
  const program: RunnableProgram = (exports, require) => {
    const library = require('@candlespan/scripts/sdk') as Record<string, (length: number) => unknown>;
    expect(require('@candlespan/scripts/sdk')).toBe(library);
    exports.default = {
      plots: {},
      start(...given: unknown[]) {
        seen.push([exports, require, library, ...Object.values(library), ...given]);
        return () => ({});
      },
    };
  };
  run(program);
  run(program);
  expect(seen[0]).toHaveLength(6 + Object.keys(LIBRARY).length);
  expect(seen[0]!.slice(-2)).toEqual([{ length: 5 }, market]);
  expect(seen[1]!.filter((each) => seen[0]!.includes(each))).toEqual([]);
});

/** All of the library, each with short lengths. */
const everything = Object.entries(LIBRARY).map(([name, { made, takes }]) => ({
  name,
  brackets: made === 'length' ? '3' : made === 'two lengths' ? '3, 2' : '',
  given: {
    number: 'bar.close',
    'two numbers': 'bar.close, bar.open',
    bar: 'bar',
    condition: 'bar.close > bar.open',
    'condition and number': 'bar.close > bar.open, bar.low',
  }[takes],
}));

test('all functions in one script: a run that ends at any bar gives the values of the full run there', () => {
  const program = scriptOf(
    `history: 'all', start() {
      ${everything.map(({ name, brackets }) => `const ${name} = _script.${name}(${brackets})`).join('\n')}
      return (bar) => ({ ${everything.map(({ name, given }) => `${name}: Number(${name}(${given}))`).join(', ')} })
    }`,
    `{ ${everything.map(({ name }) => `${name}: { type: 'line' }`).join(', ')} }`,
  );
  const full = valuesOf(run(program, scriptBars(60)));
  for (const list of Object.values(full)) {
    expect(list.some(Number.isFinite)).toBe(true);
  }
  for (let count = 1; count < 60; count++) {
    const part = valuesOf(run(program, scriptBars(60).slice(0, count)));
    expect(part).toEqual(Object.fromEntries(Object.entries(full).map(([name, list]) => [name, list.slice(0, count)])));
  }
});

describe('a rule between inputs', () => {
  const validated = (rule: string) =>
    run(scriptOf(`validate(inputs) { ${rule} }, start() { return (bar) => ({ value: 1 }) }`), bars.slice(0, 1));

  test('a text is the reason, and nothing else is one', () => {
    const problem = { text: '{problem}', values: { problem: 'length 5 is too short' }, line: null, ofInputs: true };
    expect(validated('return `length ${inputs.length} is too short`')).toEqual({ problem });
    for (const other of ['return null', 'return true', 'return 5', "return ''", '']) {
      expect(validated(other)).toHaveProperty('values');
    }
  });

  test('it changes no input, and its mistakes have a line', () => {
    const mistake = validated("'use strict'\n inputs.length = 6");
    expect(mistake).toMatchObject({ problem: { line: 3 } });
    expect(mistake).not.toHaveProperty('problem.ofInputs');
    expect(validated('const average = _script.sma(3)')).toMatchObject({ problem: { text: RUN_TEXTS.once } });
  });
});

test('start gets a switch, a word and the name of a price', () => {
  const program = scriptOf(
    'start({ on, kind, price }) { return (bar) => ({ value: on && kind === "fast" ? bar[price] : null }) }',
  );
  const [bar] = bars as [(typeof bars)[number]];
  expect(
    walk(program, [bar], { inputs: { on: true, kind: 'fast', price: 'median' }, market }, 1_000_000),
  ).toMatchObject({ values: { value: new Float64Array([bar.median]) } });
});

describe('a start without inputs', () => {
  const trial = (code: string) =>
    walk(compile(`exports.default = ${code}`), bars.slice(0, 2), { inputs: null, market }, 1_000_000);
  const inputs = `{ length: { type: 'integer', label: 'Length', default: 3 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } }`;

  test('gives the defaults without the colors, and says what the script says about itself', () => {
    const walked = trial(`{ name: 'Mine', id: 'x', inputs: ${inputs}, plots: { value: { type: 'line', color: 'line' } },
      start: (inputs) => () => ({ value: inputs.length * Object.keys(inputs).length }) }`);
    expect(valuesOf(walked)).toEqual({ value: [3, 3] });
    expect(JSON.parse((walked as { definition: string }).definition)).toEqual({
      name: 'Mine',
      inputs: {
        length: { type: 'integer', label: 'Length', default: 3 },
        line: { type: 'color', label: 'Line', default: '#3b82f6' },
      },
      plots: { value: { type: 'line', color: 'line' } },
    });
  });

  test('one with other inputs says nothing about itself', () => {
    expect(run(averages, bars.slice(0, 2))).not.toHaveProperty('definition');
  });

  test('one with other inputs that asks for it', () => {
    const code = compile(
      `exports.default = { inputs: ${inputs}, plots: { value: {} }, start: ({ length }) => () => ({ value: length }) }`,
    );
    const walked = walk(code, bars.slice(0, 1), { inputs: { length: 9 }, market, describe: true }, 1_000_000);
    expect(valuesOf(walked)).toEqual({ value: [9] });
    expect(JSON.parse((walked as { definition: string }).definition)).toMatchObject({
      inputs: { length: { default: 3 } },
    });
  });

  test.each([
    ['no inputs', `{ plots: {}, start: (inputs) => () => ({}) }`],
    ['odd inputs', `{ inputs: { a: null, b: 5 }, plots: {}, start: (inputs) => () => ({}) }`],
  ])('%s: it runs, and the page says what is wrong', (_, code) => {
    expect(trial(code)).toHaveProperty('definition');
  });

  test('what cannot be written down is a problem of the script', () => {
    expect(trial(`{ name: 5n, plots: {}, start: () => () => ({}) }`)).toMatchObject({ problem: { text: '{problem}' } });
  });
});

test('from bar 40 on: the rule sees that one first, and the lists are as long as before', () => {
  const program = scriptOf('start() { let count = 0; return ({ time }) => ({ value: ++count * 1000 + time }) }');
  const walked = walk(program, bars, { inputs: {}, market }, 1_000_000, undefined, 40);
  expect(valuesOf(walked).value!.slice(38, 42)).toEqual([NaN, NaN, 1040, 2041]);
  expect(valuesOf(walked).value).toHaveLength(100);
});

test('a plot waits if it is NaN up to the last bar. A line that is off by null does not', () => {
  const plots = '{ a: { type: "line" }, b: { type: "line" } }';
  const waits = (row: string) =>
    (run(scriptOf(`start() { return ({ time }) => (${row}) }`, plots)) as { waits: boolean }).waits;
  expect(waits('{ a: NaN, b: 1 }')).toBe(true);
  expect(waits('{ a: null, b: 1 }')).toBe(false);
  expect(waits('{ b: 1 }')).toBe(false);
  expect(waits('{ a: time === 3 ? 1 : NaN, b: 1 }')).toBe(false);
});
