import { expect, test } from 'vitest';
import { datafeedError } from '../../src/data/history-source.ts';
import { reasonOf } from '../../src/reason-of.ts';

const unspeakable = [Object.create(null), Object.assign(new Error(), { message: Object.create(null) })];

test('the message of an error or of any other object, and any other value as a text', () => {
  expect([new Error('boom'), { message: 'boom' }, 'boom', 404, Symbol('x')].map(reasonOf)).toEqual([
    'boom',
    'boom',
    'boom',
    '404',
    'Symbol(x)',
  ]);
  expect(unspeakable.map(reasonOf)).toEqual(['unknown reason', 'unknown reason']);
});

// The chart hides an empty message, and its Retry button with it.
test.each([[''], [' \n'], [undefined], [null], [new Error()], [{ message: '' }]])(
  'no reason at all is an unknown one: %j',
  (cause) => {
    expect(reasonOf(cause)).toBe('unknown reason');
    expect(datafeedError(cause).message).toBe('unknown reason');
  },
);

test('a datafeed may reject with a value that cannot be turned into a text', () => {
  for (const cause of unspeakable) {
    expect(datafeedError(cause)).toMatchObject({ code: 'datafeed', message: 'unknown reason', cause });
  }
});
