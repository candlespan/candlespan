import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { fileText, PLACE } from '../../../build/sdk-text.ts';
import { NAMES } from '../../../src/run/globals.ts';
import { guard } from '../../../src/run/guard.ts';
import { EXAMPLE } from '../../../src/scripts/editor/example.ts';
import { SAMPLES } from '../../../src/scripts/editor/samples.ts';
import { GLOBALS, SDK } from '../../../src/scripts/editor/sdk-text.ts';
import { nameIn } from '../../../src/scripts/name-in.ts';

const TSC = fileURLToPath(new URL('../../../node_modules/typescript/bin/tsc', import.meta.url));
const OPTIONS = {
  noLib: true,
  target: 'es2022',
  module: 'esnext',
  moduleResolution: 'bundler',
  strict: true,
  noEmit: true,
  types: [],
  pretty: false,
};

/** What an editor would mark in a text: the line and what is said. */
function marksOf(text: string): string[] {
  const place = realpathSync(mkdtempSync(join(tmpdir(), 'candlespan-sdk-')));
  try {
    writeFileSync(join(place, 'tsconfig.json'), JSON.stringify({ compilerOptions: OPTIONS, include: ['*.ts'] }));
    writeFileSync(join(place, 'sdk.d.ts'), SDK);
    writeFileSync(join(place, 'globals.d.ts'), GLOBALS);
    writeFileSync(join(place, 'mine.ts'), text);
    execFileSync(process.execPath, [TSC, '-p', place], { cwd: place, encoding: 'utf8' });
    return [];
  } catch (error) {
    const said = (error as { stdout: string }).stdout;
    return said
      .split('\n')
      .filter((line) => line.includes('error'))
      .map((line) => line.replace(/\((\d+),\d+\): error TS\d+/, ' $1'));
  } finally {
    rmSync(place, { recursive: true });
  }
}

test('the texts for the editor are those of today: node build/sdk-text.ts', () => {
  expect(readFileSync(PLACE, 'utf8')).toBe(fileText());
});

test('the types name what the sandbox gives, and nothing else', () => {
  const functions = [...SDK.matchAll(/^export function (\w+)/gm)].map(([, name]) => name);
  expect(functions.sort()).toEqual(Object.keys(guard(0).library).sort());
  const values = new Set([...GLOBALS.matchAll(/^declare (?:var|function) (\w+)/gm)].map(([, name]) => name));
  // `undefined` is part of the language.
  expect([...NAMES].filter((name) => !values.has(name))).toEqual(['undefined']);
  expect(values.size).toBe(NAMES.size - 1);
});

test('a script that is right has no mark', () => {
  const text = `import { ema, script, sma } from '@candlespan/scripts/sdk'
export default script({
  name: 'Trend',
  inputs: { fast: { type: 'integer', label: 'Fast', default: 10, min: 1 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } },
  plots: { quick: { type: 'line', color: 'line', width: 'fast' }, bars: { type: 'columns' } },
  pane: 'own',
  start({ fast }, market) {
    const quick = ema(fast)
    const slow = sma(fast * 2)
    const seen = new Map<string, number>()
    const last: Partial<Record<string, number>> = {}
    for (const x of new Set([1, 2])) seen.set(String(x), [1, 2, x].map((y) => y ** 2).at(-1) ?? Math.max(1, market.tickSize))
    return (bar) => ({ quick: quick(bar.close), bars: slow(bar.typical) - (last['a'] ?? 0) })
  },
})
`;
  expect(marksOf(text)).toEqual([]);
});

test.each([EXAMPLE, ...SAMPLES].map((source) => [nameIn(source), source]))(
  'the example "%s" has no mark',
  (_, source) => {
    expect(marksOf(source)).toEqual([]);
  },
);

test.each([
  ['Date.now()', "Cannot find name 'Date'."],
  ['Math.random()', "Property 'random' does not exist on type 'Math'."],
  ['window', "Cannot find name 'window'."],
  ["fetch('x')", "Cannot find name 'fetch'."],
  ["eval('1')", "Cannot find name 'eval'."],
  ['setTimeout(() => {}, 1)', "Cannot find name 'setTimeout'."],
  ["ema('5')", "Argument of type 'string' is not assignable to parameter of type 'number'."],
  ["import('./other')", "Cannot find module './other' or its corresponding type declarations."],
])('what a script does not have is marked: %s', (code, said) => {
  expect(
    marksOf(`import { ema } from '@candlespan/scripts/sdk'\nexport const average = ema(1)\nexport const x = ${code}\n`),
  ).toEqual([`mine.ts 3: ${said}`]);
});

test('a switch, a choice, a price and a rule between inputs have their types', () => {
  const text = (kind: string) => `import { script, sma } from '@candlespan/scripts/sdk'
export default script({
  name: 'Average',
  inputs: {
    kind: { type: 'choice', label: 'Kind', options: ['simple', 'fast'], default: 'fast', labels: { fast: 'Newer bars count more' } },
    price: { type: 'source', label: 'Price', default: 'close' },
    wait: { type: 'switch', label: 'Wait', default: true },
  },
  plots: { a: { type: 'columns' } },
  history: 'all',
  validate: ({ kind }) => (kind === '${kind}' ? 'no' : null),
  start({ price, wait }) {
    const average = sma(3)
    return (bar) => {
      const value = average(bar[price])
      return { a: wait && !bar.closed ? null : value }
    }
  },
})
`;
  expect(marksOf(text('fast'))).toEqual([]);
  expect(marksOf(text('fsat')).map((mark) => mark.split(':')[0])).toEqual(['mine.ts 11']);
});

test('a mark takes a text, a line a number, and both a color of the script', () => {
  const text = (line: string, turn: string) => `import { script } from '@candlespan/scripts/sdk'
export default script({
  name: 'Turns',
  inputs: { wait: { type: 'integer', label: 'Wait', default: 5, min: 1, max: 500 }, up: { type: 'color', label: 'Up', default: '#3b82f6' } },
  plots: { line: { type: 'points', color: 'up', ahead: 26 }, turn: { type: 'mark', place: 'above', color: 'up', back: 'wait' } },
  start: () => (bar) => ({
    line: ${line},
    turn: ${turn},
  }),
})
`;
  const linesOf = (line: string, turn: string) =>
    marksOf(text(line, turn))
      .filter((mark) => mark.startsWith('mine.ts'))
      .map((mark) => mark.split(':')[0]);
  expect(linesOf("bar.closed ? { value: bar.close, color: 'up' } : null", "{ text: 'High', color: null }")).toEqual([]);
  expect(linesOf('5', "bar.closed ? 'High' : null")).toEqual([]);
  expect(linesOf("{ value: 5, color: 'wait' }", '5')).toEqual(['mine.ts 7', 'mine.ts 8']);
  expect(linesOf("'High'", "{ text: 'High', color: 'upp' }")).toEqual(['mine.ts 7', 'mine.ts 8']);
});

test('a wrong name of an input, of a value of a bar and of a color is marked at its line', () => {
  const text = `import { script } from '@candlespan/scripts/sdk'
export default script({
  name: 'Trend',
  inputs: { length: { type: 'integer', label: 'Length', default: 10 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } },
  plots: { a: { type: 'line', color: 'lines' } },
  fills: [{ between: ['a', 'b'], color: 'line' }],
  start({ lenght }) {
    return (bar) => ({ a: bar.closee + lenght })
  },
})
`;
  expect(marksOf(text).map((mark) => mark.split(':')[0])).toEqual(['mine.ts 5', 'mine.ts 6', 'mine.ts 7', 'mine.ts 8']);
});
