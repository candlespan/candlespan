import { describe, expect, test } from 'vitest';
import { fromMonaco, MOST_MARKS } from '../../../src/scripts/editor/from-monaco.ts';

const mark = { line: 3, column: null, text: 'wrong' };

test('what the frame says comes through as a copy of the fields we know', () => {
  expect(fromMonaco({ type: 'opened', more: 1 })).toEqual({ type: 'opened' });
  expect(fromMonaco({ type: 'changed', textId: 2, text: 'a', more: 1 })).toEqual({
    type: 'changed',
    textId: 2,
    text: 'a',
  });
  expect(fromMonaco({ type: 'save', textId: 2, text: '' })).toEqual({ type: 'save', textId: 2, text: '' });
  expect(fromMonaco({ type: 'checked', textId: 2, marks: [{ ...mark, more: 1 }] })).toEqual({
    type: 'checked',
    textId: 2,
    marks: [mark],
  });
  expect(fromMonaco({ type: 'failed', reason: 'gone' })).toEqual({ type: 'failed', reason: 'gone' });
});

test('a long message of TypeScript is cut', () => {
  const marks = [{ ...mark, text: 'x'.repeat(10_000) }];
  expect(fromMonaco({ type: 'checked', textId: 2, marks })).toEqual({
    type: 'checked',
    textId: 2,
    marks: [{ ...mark, text: 'x'.repeat(500) }],
  });
});

describe('anything else is no message', () => {
  const none: [string, unknown][] = [
    ['nothing', null],
    ['a text', 'changed'],
    ['another type', { type: 'run', textId: 1, text: '' }],
    ['no text id', { type: 'changed', text: 'a' }],
    ['a text id that is no whole number', { type: 'save', textId: 1.5, text: 'a' }],
    ['no text', { type: 'save', textId: 1 }],
    ['a text without end', { type: 'changed', textId: 1, text: 'x'.repeat(5_000_001) }],
    ['marks that are no list', { type: 'checked', textId: 1, marks: { length: 1, 0: mark } }],
    ['too many marks', { type: 'checked', textId: 1, marks: Array(MOST_MARKS + 1).fill(mark) }],
    ['a mark without a line', { type: 'checked', textId: 1, marks: [{ ...mark, line: 0 }] }],
    ['a mark in no column', { type: 'checked', textId: 1, marks: [{ ...mark, column: '1' }] }],
    ['a mark that says nothing', { type: 'checked', textId: 1, marks: [mark, { line: 1, column: 1 }] }],
  ];
  test.each(none)('%s', (_, given) => expect(fromMonaco(given)).toBeNull());
});
