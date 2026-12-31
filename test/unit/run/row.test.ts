import { expect, test } from 'vitest';
import { answerFrom, Rows } from '../../../src/run/row.ts';

const definition = {
  plots: { value: { type: 'line' }, turn: { type: 'mark' } },
  inputs: { up: { type: 'color' }, length: { type: 'integer' } },
};

/** What a chart gets for these rows, one per bar. */
function answerOf(...rows: unknown[]) {
  const all = new Rows(definition, rows.length);
  rows.forEach((row, bar) => all.take(row, bar));
  return answerFrom(all.lists);
}
const lineOf = (...values: unknown[]) => answerOf(...values.map((value) => ({ value }))).value;
const markOf = (...values: unknown[]) => answerOf(...values.map((turn) => ({ turn }))).turn;

test('numbers alone and texts alone are lists', () => {
  expect(answerOf({ value: 1, turn: 'Up' }, {}, null)).toEqual({
    value: Float64Array.of(1, NaN, NaN),
    turn: ['Up', null, null],
  });
});

test('a color is beside its value, and null where a bar has none', () => {
  expect(lineOf({ value: 5, color: 'up' }, { value: 5 }, 5)).toEqual({
    values: Float64Array.of(5, 5, 5),
    colors: ['up', null, null],
  });
  expect(markOf('a', { text: 'b', color: 'up' })).toEqual({ values: ['a', 'b'], colors: [null, 'up'] });
});

test('a plot with a name that is longer than 100 characters has no list', () => {
  const [long, short] = ['x'.repeat(101), 'x'.repeat(100)];
  expect(Object.keys(new Rows({ plots: { [long]: {}, [short]: {} } }, 1).lists)).toEqual([short]);
});

test('what is no number has no color either', () => {
  expect(lineOf({ value: NaN, color: 'up' }, { value: '5' }, {}, [], '5', true, null, undefined, () => 1)).toEqual(
    new Float64Array(9).fill(NaN),
  );
});

test('what is no text has no color either', () => {
  expect(markOf(5, '', { text: 5, color: 'up' }, { value: 'Up' }, NaN, true)).toEqual(Array(6).fill(null));
});

test('a color that is no color input: the value stays', () => {
  const rows = ['length', 'upp', 'constructor', 5].map((color) => ({ value: 1, color }));
  expect(lineOf(...rows)).toEqual(Float64Array.of(1, 1, 1, 1));
});

test('a text is cut to 40 characters', () => {
  expect(markOf('x'.repeat(50))).toEqual(['x'.repeat(40)]);
});

test('each member is read once', () => {
  const read: string[] = [];
  const heard = (name: string, members: object) =>
    new Proxy(members, { get: (all, key) => (read.push(`${name}.${String(key)}`), Reflect.get(all, key) as unknown) });
  answerOf(
    heard('row', {
      value: heard('value', { value: 1, color: 'up' }),
      turn: heard('turn', { text: 'Up', color: 'up' }),
    }),
  );
  expect(read).toEqual(['row.value', 'value.value', 'value.color', 'row.turn', 'turn.text', 'turn.color']);
});

test('from a bar on: new lists, and the whole ones stay', () => {
  const rows = new Rows(definition, 3);
  for (const bar of [0, 1, 2]) {
    rows.take({ value: { value: bar, color: 'up' }, turn: `${bar}` }, bar);
  }
  const { lists } = rows;
  expect(answerFrom(lists, 2)).toEqual({ value: { values: Float64Array.of(2), colors: ['up'] }, turn: ['2'] });
  expect(answerFrom(lists, 3)).toEqual({ value: { values: new Float64Array(0), colors: [] }, turn: [] });
  expect(answerFrom(lists)).toEqual({
    value: { values: Float64Array.of(0, 1, 2), colors: ['up', 'up', 'up'] },
    turn: ['0', '1', '2'],
  });
});
