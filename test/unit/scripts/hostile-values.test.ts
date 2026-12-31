import { expect, test } from 'vitest';
import { checkAnswer } from '../../../src/indicators/answer.ts';
import { inPlace } from '../../../src/scripts/history.ts';
import { pendingRun, ScriptWorker } from '../../../src/scripts/script-worker.ts';
import { bar } from '../../helpers/bars.ts';
import { fakeChannel, FakeWorker } from '../../helpers/scripts/fake-port.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

// Nothing that a Worker says is believed: these are the messages that our part in it would never send.
const bars = Array.from({ length: 5 }, (_, i) => bar(i * 60_000));
const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'America/New_York', intervals: [] };
const definition = {
  inputs: {
    up: { type: 'color', label: 'Up', default: '#fff' },
    length: { type: 'integer', label: 'Length', default: 3 },
  },
  plots: { line: { type: 'line', color: 'up' }, turn: { type: 'mark', place: 'above', color: 'up' } },
} as const;
const texts = ['a', null, 'b', null, null];
const right = () => ({
  line: { values: Float64Array.of(1, 2, 3, 4, 5), colors: ['up', null, null, null, 'up'] as unknown[] } as unknown,
  turn: texts as unknown,
});

/** What the chart makes of it, or why not. */
async function checked(values: unknown): Promise<string> {
  const { port1, port2 } = fakeChannel();
  const worker = new ScriptWorker(
    port1,
    { clock: new FakeClock(), visible: () => true, limit: () => 1000, over: () => {} },
    { code: 'A' },
  );
  const says = new FakeWorker(port2);
  const { run, answered } = pendingRun(
    { id: 'script:a', version: 1, bars, complete: true, symbol, interval: '1m', inputs: {} },
    new AbortController().signal,
  );
  worker.add(run);
  says.ready();
  says.begins(1);
  says.say(structuredClone({ is: 'values', run: 1, values, warmup: 0 }));
  const answer = await Promise.race([answered, new Promise<null>((resolve) => setTimeout(resolve, 0, null))]);
  if (!answer) {
    return 'not heard';
  }
  try {
    return checkAnswer(answer, { bars: 5, known: 0, complete: true }, definition).type;
  } catch (error) {
    return (error as Error).message;
  }
}

test('a right answer is taken', async () => {
  expect(await checked(right())).toBe('values');
});

const holes = ['a', 'b', 'c', 'd', 'e'];
delete holes[2];
test.each<[name: string, values: unknown, why: string]>([
  ['4 texts', { ...right(), turn: texts.slice(1) }, '"turn" has 4 values for 5 bars'],
  ['6 texts', { ...right(), turn: [...texts, null] }, '"turn" has 6 values for 5 bars'],
  ['a billion texts', { ...right(), turn: new Array(1e9) }, '"turn" has 1000000000 values'],
  ['a hole', { ...right(), turn: holes }, 'undefined for bar 2'],
  ['a length alone', { ...right(), turn: { length: 5 } }, '"turn" is no list'],
  ['41 characters', { ...right(), turn: ['x'.repeat(41), null, null, null, null] }, 'a text of 41 characters'],
  [
    '10 million characters',
    { ...right(), turn: ['x'.repeat(1e7), null, null, null, null] },
    'a text of 10000000 characters',
  ],
  ['a number in a mark', { ...right(), turn: [5, null, null, null, null] }, '"turn" has 5 for bar 0'],
  ['a text in a line', { ...right(), line: ['5', 1, 1, 1, 1] }, '"line" has "5" for bar 0'],
  ['Infinity', { ...right(), line: Float64Array.of(1, 2, Infinity, 4, 5) }, '"line" has Infinity for bar 2'],
  ['large whole numbers', { ...right(), line: new BigInt64Array(5) }, '"line" has 0 for bar 0'],
  [
    '4 colors',
    { ...right(), line: { values: new Float64Array(5), colors: ['up', 'up', 'up', 'up'] } },
    '"line" has 4 colors for 5 values',
  ],
  [
    'a color that is no input',
    { ...right(), line: { values: new Float64Array(5), colors: ['upp', null, null, null, null] } },
    'the color "upp" for bar 0',
  ],
  [
    'an input that is no color',
    { ...right(), line: { values: new Float64Array(5), colors: ['length', null, null, null, null] } },
    'the color "length" for bar 0',
  ],
  [
    'colors in colors',
    { ...right(), line: { values: { values: new Float64Array(5), colors: [] }, colors: [] } },
    '"line" is no list',
  ],
  ['a plot too many', { ...right(), more: texts }, 'the unknown plot "more"'],
  [
    'the list of colors as a plot',
    { ...right(), 'line\ncolors': new Float64Array(5) },
    'the unknown plot "line\ncolors"',
  ],
  ['a plot too few', { line: right().line }, 'no values for the plot "turn"'],
  ['nothing', null, 'not heard'],
  ['one long list in place of all', new Float64Array(1e6), 'not heard'],
])('refused: %s', async (_, values, why) => {
  // A list that somebody walks over to its end would be a test that takes too long.
  expect(await checked(values)).toContain(why);
});

test('put in place among more bars, a wrong list is still refused', () => {
  const placed = (values: unknown) => () =>
    checkAnswer(
      { type: 'values', values: inPlace(values, 3, 8), warmup: 3 },
      { bars: 8, known: 0, complete: true },
      definition,
    );
  expect(placed(right())).not.toThrow();
  expect(placed({ ...right(), turn: new Array(1e9) })).toThrow('"turn" has 1000000000 values');
  expect(placed({ ...right(), line: { values: new Float64Array(5), colors: ['up'] } })).toThrow('"line" has 1 colors');
});
