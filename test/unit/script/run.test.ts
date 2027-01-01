import { transform } from 'sucrase';
import { expect, test } from 'vitest';
import { runWithoutSandbox } from '../../../src/script/run.ts';

const programOf = (source: string) =>
  ({
    format: 1,
    code: transform(source, { transforms: ['typescript', 'imports'], disableESTransforms: true }).code,
  }) as const;

const average = (
  rule: string,
  plots = "{ average: { type: 'line', color: 'line' } }",
) => `import { script, sma } from '@candlespan/scripts/sdk'
export default script({
  name: 'Average',
  inputs: { length: { type: 'integer', label: 'Length', default: 3, min: 1 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } },
  plots: ${plots},
  start({ length }) {
    const average = sma(length)
    return (bar) => ${rule}
  },
})`;
const works = average('({ average: average(bar.close) })');

const symbol = { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'America/New_York', intervals: ['1m'] } as const;
const bars = [10, 11, 12, 16].map((close, i) => ({
  time: i * 60_000,
  open: close,
  high: close,
  low: close,
  close,
  closed: true,
}));
const request = { symbol, interval: '1m', bars } as const;

test('it gives a value for each bar, null for none, and what the script says about itself', () => {
  expect(runWithoutSandbox(programOf(works), request)).toEqual({
    type: 'values',
    values: { average: [null, null, 11, 13] },
    colors: {},
    definition: {
      name: 'Average',
      pane: 'main',
      plots: { average: { type: 'line', color: 'line' } },
      inputs: {
        length: { type: 'integer', label: 'Length', default: 3, min: 1 },
        line: { type: 'color', label: 'Line', default: '#3b82f6' },
      },
    },
  });
});

test('texts of a mark, and the names of the colors beside the values', () => {
  const plots = "{ average: { type: 'line', color: 'line' }, high: { type: 'mark', place: 'above', color: 'line' } }";
  const marked = average(
    "({ average: { value: average(bar.close), color: bar.close > 12 ? 'line' : null }, high: bar.close > 12 ? 'High' : null })",
    plots,
  );
  expect(runWithoutSandbox(programOf(marked), request)).toMatchObject({
    values: { average: [null, null, 11, 13], high: [null, null, null, 'High'] },
    colors: { average: [null, null, null, 'line'] },
  });
});

test('an input that is missing takes its default', () => {
  expect(runWithoutSandbox(programOf(works), { ...request, inputs: { length: 1 } })).toMatchObject({
    values: { average: [10, 11, 12, 16] },
  });
  expect(runWithoutSandbox(programOf(works), { ...request, inputs: {} })).toMatchObject({
    values: { average: [null, null, 11, 13] },
  });
});

test('a mistake has its line in the source, and our words in English', () => {
  const problemOf = (source: string) => runWithoutSandbox(programOf(source), request);
  expect(problemOf(average('({ average: none })'))).toEqual({
    type: 'problem',
    problem: { text: 'ReferenceError: none is not defined' },
    line: 8,
  });
  expect(problemOf(average('({ average: bar.close })'))).toEqual({
    type: 'problem',
    problem: { text: 'sma() has to be called exactly once for every bar' },
    line: 7,
  });
  expect(problemOf('const a = 1')).toEqual({
    type: 'problem',
    problem: { text: 'export default script({ … }) is missing' },
    line: null,
  });
  expect(runWithoutSandbox({ format: 1, code: '\nimport("node:fs")\n' }, request)).toEqual({
    type: 'problem',
    problem: { text: 'a script cannot import anything else' },
    line: 2,
  });
  // The compiler lets it through.
  expect(problemOf('let a\nlet a')).toMatchObject({
    type: 'problem',
    problem: { text: expect.stringMatching(/^SyntaxError/) },
  });
});

test('inputs that the script refuses are said to be the reason, so that nobody asks again before they change', () => {
  const picky = works.replace('start(', "validate: ({ length }) => length < 9 || 'Shorter, please',\n  start(");
  expect(runWithoutSandbox(programOf(picky), { ...request, inputs: { length: 9 } })).toEqual({
    type: 'problem',
    problem: { text: 'Shorter, please' },
    line: null,
    ofInputs: true,
  });
  expect(runWithoutSandbox(programOf(picky), request)).toMatchObject({ type: 'values' });
  expect(runWithoutSandbox(programOf(average('nothing')), request)).not.toHaveProperty('ofInputs');
});

test('a definition that a chart would refuse is a problem here too', () => {
  const wrong = average('({ average: average(bar.close) })', "{ average: { type: 'line', color: 'none' } }");
  expect(runWithoutSandbox(programOf(wrong), request)).toMatchObject({
    type: 'problem',
    problem: { text: expect.stringContaining('none') },
    line: null,
  });
  const unknown = average('({ average: average(bar.close) })', "{ average: { type: 'cloud' } }");
  expect(runWithoutSandbox(programOf(unknown), request)).toMatchObject({ type: 'problem' });
});

test('it throws for bars that are none', () => {
  const run = (broken: object) => () =>
    runWithoutSandbox(programOf(works), { ...request, bars: [bars[0]!, { ...bars[1]!, ...broken }] });
  expect(run({ time: NaN })).toThrow('bar 1: its "time" has to be a number above that of the bar before');
  expect(run({ time: 0 })).toThrow('bar 1: its "time" has to be a number above that of the bar before');
  expect(run({ close: NaN })).toThrow('bar 1: its "close" has to be a number');
});
