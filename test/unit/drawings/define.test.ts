import { expect, test } from 'vitest';
import { checkInputs, defineDrawing } from '../../../src/drawings/tools/define.ts';
import { trendLine } from '../../../src/drawings/tools/trend-line.ts';

test('checkInputs fills in what is missing', () => {
  const values = checkInputs(trendLine, { width: 3 });
  expect(values).toEqual({ color: '#8b5cf6', width: 3, style: 'solid', extend: 'none', text: '' });
  expect(Object.isFrozen(values)).toBe(true);
  expect(checkInputs(trendLine, { width: 1, color: '#ABCDEF', style: 'dashed', extend: 'both', text: 'A' })).toEqual({
    width: 1,
    color: '#ABCDEF',
    style: 'dashed',
    extend: 'both',
    text: 'A',
  });
  expect(checkInputs(trendLine, { width: 10 }).width).toBe(10);
});

test.each([
  [{ width: 2.5 }, '"width" has to be a whole number from 1 to 10, got 2.5'],
  [{ width: 0 }, '"width" has to be a whole number from 1 to 10, got 0'],
  [{ width: 11 }, '"width" has to be a whole number from 1 to 10, got 11'],
  [{ width: NaN }, '"width" has to be a whole number from 1 to 10, got NaN'],
  [{ width: '2' }, '"width" has to be a whole number from 1 to 10, got "2"'],
  [{ width: null }, '"width" has to be a whole number from 1 to 10, got null'],
  [{ color: 'red' }, '"color" has to be a color like #8b5cf6, got "red"'],
  [{ color: 'x#8b5cf6x' }, '"color" has to be a color like #8b5cf6, got "x#8b5cf6x"'],
  [{ extend: 'left' }, '"extend" has to be one of none, right, both, got "left"'],
  [{ witdh: 2 }, 'there is no input "witdh"'],
  [{ toString: 2 }, 'there is no input "toString"'],
])('checkInputs throws and names tool, input and value: %j', (given, message) => {
  expect(() => checkInputs(trendLine, given)).toThrow(new RangeError(`trend-line: ${message}`));
});

test('an integer without limits takes every one', () => {
  const tool = defineDrawing({
    id: 'a',
    name: 'A',
    points: 1,
    inputs: { n: { type: 'integer', label: 'N', default: 0 } },
    shapes: () => [],
  });
  expect(checkInputs(tool, { n: -1e9 })).toEqual({ n: -1e9 });
});

test('undefined counts as missing', () => {
  expect(checkInputs(trendLine, { width: undefined })).toEqual(checkInputs(trendLine, {}));
});

test('the tool is frozen, with its inputs', () => {
  expect([trendLine, trendLine.inputs, ...Object.values(trendLine.inputs)].every(Object.isFrozen)).toBe(true);
});
