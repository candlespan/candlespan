import { expect, test } from 'vitest';
import { withLeftOut } from '../../../src/host/left-out.ts';

/** One letter per key. */
const list = (keys: string) => [...keys].map((key) => ({ key }));
const known = (keys: string) => list(keys.replace(/[A-Z]/g, ''));
const after = (stored: string, next: string, read = known(stored)) =>
  (withLeftOut(list(stored), read, list(next)) as { key: string }[]).map(({ key }) => key).join('');

test.each([
  ['aXb', 'ab', 'aXb'],
  ['aXb', 'abc', 'aXbc'],
  ['aXb', 'ba', 'baX'],
  ['aXb', 'b', 'Xb'],
  ['aXb', 'a', 'aX'],
  ['aXb', '', 'X'],
  ['XYa', 'ca', 'XYca'],
  ['aXY', 'a', 'aXY'],
  ['aXbY', 'bca', 'bYcaX'],
])('capitals are left out by `read`: of %s stays with %s: %s', (stored, next, result) => {
  expect(after(stored, next)).toBe(result);
});

test('one that comes back by itself is not there twice', () => {
  expect(after('aXb', 'aXb')).toBe('aXb');
  expect(after('aXb', 'Xab')).toBe('Xab');
});

test('garbage without a key goes', () => {
  const a = { key: 'a' };
  expect(withLeftOut([a, 5, null, { id: 1 }, { key: 2 }], [a], [a])).toEqual([a]);
});

test('no lists: `next` itself', () => {
  const [one, two] = [list('a'), { a: 1 }];
  expect(withLeftOut(two, one, one)).toBe(one);
  expect(withLeftOut(one, two, one)).toBe(one);
  expect(withLeftOut(one, one, two)).toBe(two);
});
