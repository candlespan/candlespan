import { expect, test } from 'vitest';
import { plain, sameJson } from '../../src/json.ts';

test('a copy that nobody can change', () => {
  const given = [{ list: [1, 2] }];
  const copy = plain(given) as typeof given;
  given[0]!.list.push(3);
  expect(copy).toEqual([{ list: [1, 2] }]);
  for (const part of [copy, copy[0], copy[0]!.list]) {
    expect(Object.isFrozen(part)).toBe(true);
  }
  const named = plain(JSON.parse('{"__proto__":{"a":1}}')) as object;
  expect(Object.keys(named)).toEqual(['__proto__']);
  expect(Object.getPrototypeOf(named)).toBe(Object.prototype);
});

test('what JSON does not have', () => {
  const loop: unknown[] = [];
  loop.push(loop);
  for (const wrong of [undefined, () => 1, Symbol('a'), 5n, loop]) {
    expect(() => plain(wrong)).toThrow(TypeError);
  }
  expect(plain([Number.NaN, new Date(0)])).toEqual([null, '1970-01-01T00:00:00.000Z']);
});

test('the order of names does not count, that of a list does', () => {
  expect(sameJson({ a: 1, b: [{ c: null }] }, { b: [{ c: null }], a: 1 })).toBe(true);
  expect(sameJson([1, 2], [2, 1])).toBe(false);
  expect(sameJson([1, 2], [1])).toBe(false);
  expect(sameJson({ a: 1 }, { a: '1' })).toBe(false);
});

test('[] is not {}, null is not {}, and undefined is a missing name', () => {
  for (const [a, b] of [
    [[], {}],
    [null, {}],
    [null, undefined],
    [0, null],
    ['', {}],
  ]) {
    expect([sameJson(a, b), sameJson(b, a)]).toEqual([false, false]);
  }
  // JSON would not write it.
  expect(sameJson({}, { a: undefined })).toBe(true);
});

test('a name that the prototype has', () => {
  for (const text of ['{"constructor":1}', '{"__proto__":{}}']) {
    expect([sameJson({}, JSON.parse(text)), sameJson(JSON.parse(text), {})]).toEqual([false, false]);
    expect(sameJson(JSON.parse(text), JSON.parse(text))).toBe(true);
  }
});
