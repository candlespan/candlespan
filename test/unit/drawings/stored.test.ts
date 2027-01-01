// What comes out of the storage of a trader, and the options of a page.
import { expect, test } from 'vitest';
import { drawings, trendLine } from '../../../src/drawings.ts';
import { timeOfPoint } from '../../../src/drawings/chart/words.ts';
import { readStarts } from '../../../src/drawings/starts.ts';
import { readDrawings } from '../../../src/drawings/stored-list.ts';
import { LINE } from '../../helpers/drawings/frames.ts';

const GOOD = { key: 'a', symbolId: 'ACME', tool: 'trend-line', points: LINE, inputs: {} };

test.each([
  ['a tool that is no text', { tool: 5 }],
  ['no points', { points: undefined }],
  ['an empty list of points', { points: [] }],
  ['one point of two that is broken', { points: [LINE[0], null] }],
  ['a price that is no number', { points: [LINE[0], { ...LINE[1], price: null }] }],
  ['an interval that is no text', { points: [LINE[0], { ...LINE[1], interval: 5 }] }],
  ['an interval that nobody knows', { points: [LINE[0], { ...LINE[1], interval: 'soon' }] }],
  ['a time that no date can hold', { points: [LINE[0], { ...LINE[1], time: 1.7e18 }] }],
  ['one that is as far back', { points: [{ ...LINE[0], time: -1.7e18 }, LINE[1]] }],
  ['a time that no date can hold in Tokyo', { points: [LINE[0], { ...LINE[1], time: 8.64e15 }] }],
  ['no inputs', { inputs: undefined }],
])('a stored drawing with %s is left out, and the others are there', (_, broken) => {
  expect(readDrawings([{ ...GOOD, key: 'b', ...broken }, GOOD])).toEqual([GOOD]);
});

test('of the favorites those without a name are left out, and one of a tool that nobody has here stays', () => {
  const { read, default: none } = drawings({ available: [trendLine] }).settings!.favorites;
  expect(none).toEqual([]);
  expect(read([{ key: 'trend-line' }, { key: 'acme/zone' }, { key: 5 }, null, 'ray', { key: '' }])).toEqual([
    { key: 'trend-line' },
    { key: 'acme/zone' },
  ]);
  expect(() => read('trend-line')).toThrow('needs a list such as [{ key: "trend-line" }]');
});

test.each([1, -1])(
  'one near the end of what a date can hold (%s) can be written on every clock, or is left out',
  (way) => {
    const points = Array.from({ length: 80 }, (_, i) => ({ ...LINE[1]!, time: way * (8.64e15 - i * 3 * 36e5) }));
    const drawn = readDrawings(points.map((point, i) => ({ ...GOOD, key: `${i}`, points: [LINE[0], point] })));
    expect(drawn.length).toBeGreaterThan(0);
    for (const { points } of drawn) {
      for (const zone of ['Asia/Tokyo', 'America/New_York', 'Pacific/Kiritimati']) {
        expect(() => timeOfPoint({ ...points[1]!, interval: '1h' }, false, zone, 'en-US')).not.toThrow();
      }
    }
  },
);

test('what is no list, or no object of looks, is refused as a whole', () => {
  expect(() => readDrawings({ 0: GOOD })).toThrow('have to be a list');
  for (const value of [null, 'red', []]) {
    expect(() => readStarts(value)).toThrow('has to be an object');
  }
  expect(readStarts({ 'trend-line': { inputs: { width: 4 } }, text: { inputs: null }, channel: null })).toEqual({
    'trend-line': { inputs: { width: 4 } },
  });
});

test('a tool without an id or shapes, and a switch that is no boolean, throw', () => {
  for (const tool of [null, 'trend-line', { id: 'a' }, { ...trendLine, id: undefined }]) {
    expect(() => drawings({ available: [tool as never] })).toThrow('"available" must be a list of tools');
  }
  expect(() => drawings(null as never)).toThrow('options must be an object');
  for (const name of ['controls', 'magnet', 'keyboard']) {
    expect(() => drawings({ available: [], [name]: 'yes' })).toThrow(`"${name}" must be a boolean, got string`);
  }
});
