import { expect, test } from 'vitest';
import { shownNames } from '../../../src/scripts/shown-names.ts';
import type { ScriptId } from '../../../src/scripts/types.ts';

const shown = (...scripts: [ScriptId, string][]) => [...shownNames(scripts.map(([id, name]) => ({ id, name })))];

test('of scripts with one name the oldest keeps it, whatever the order of the list, and the others get a number', () => {
  expect(shown(['script:3', 'Trend'], ['script:1', 'Trend'], ['script:2', 'Slope'])).toEqual([
    ['script:1', 'Trend'],
    ['script:2', 'Slope'],
    ['script:3', 'Trend (2)'],
  ]);
});

test('signs that nobody sees make no other name', () => {
  expect(shown(['script:1', 'Trend'], ['script:2', 'Trend\u3164']).map(([, name]) => name)).toEqual([
    'Trend',
    'Trend\u3164 (2)',
  ]);
});

test('a number that a trader has written into a name is not given twice', () => {
  expect(
    shown(['script:1', 'Trend'], ['script:2', 'Trend'], ['script:3', 'Trend (2)'], ['script:4', 'Trend']).map(
      ([, name]) => name,
    ),
  ).toEqual([...['Trend', 'Trend (3)', 'Trend (2)', 'Trend (4)']]);
});
