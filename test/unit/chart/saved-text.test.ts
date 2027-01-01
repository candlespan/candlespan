import { expect, test } from 'vitest';
import { readSaved } from '../../../src/chart/saved-text.ts';
import type { ChartError } from '../../../src/types.ts';

function read(saved: unknown) {
  const errors: ChartError[] = [];
  return {
    text: readSaved(saved, (error) => errors.push(error)),
    errors,
    messages: errors.map(({ code, message }) => `${code} ${message}`),
  };
}

test('nothing and null: {}, no report', () => {
  for (const nothing of [undefined, null]) {
    expect(read(nothing)).toMatchObject({ text: {}, errors: [] });
  }
});

test('a copy: the page can still change its own one, and nobody the one of the chart', () => {
  const saved = { layout: { volume: { height: 0.4 } } };
  const { text, errors } = read(saved);
  saved.layout.volume.height = 1;
  expect([text, errors]).toEqual([{ layout: { volume: { height: 0.4 } } }, []]);
  expect(Object.isFrozen(text.layout!.volume)).toBe(true);
});

test('a circle, 5n, a getter that throws: {} and one report', () => {
  const circle: { layout?: unknown } = {};
  circle.layout = circle;
  const boom = new Error('boom');
  const getter = {
    get layout() {
      throw boom;
    },
  };
  for (const saved of [circle, { layout: 5n }, getter]) {
    const { text, messages } = read(saved);
    expect([text, messages]).toEqual([{}, [expect.stringMatching(/^invalid-data "saved" is not used: ./)]]);
  }
  expect(read(getter).errors[0]).toMatchObject({ message: '"saved" is not used: boom', cause: boom });
});

test.each([
  ['x', 'the text "x"'],
  [
    `{"layout":{"volume":{"height":0.4,"opacity":1}}}`,
    'the text "{\\"layout\\":{\\"volume\\":{\\"height\\":0.4,\\"opaci…"',
  ],
  [5, '5'],
  [[], 'a list'],
  [true, 'true'],
])('%j is no object: {} and one report', (saved, kind) => {
  const { text, messages } = read(saved);
  expect([text, messages]).toEqual([{}, [`invalid-data "saved" is not used: it has to be an object, got ${kind}`]]);
});

test('a home and a module that are no objects are reported, and all of it stays', () => {
  const saved = { layout: 'x', person: { volume: 5, indicators: null, look: { grid: false } }, later: 5 };
  const { text, messages } = read(saved);
  expect(text).toEqual(saved);
  expect(messages).toEqual([
    'invalid-data "saved.layout" is not used: it has to be an object, got the text "x"',
    'invalid-data "saved.person.volume" is not used: it has to be an object, got 5',
    'invalid-data "saved.person.indicators" is not used: it has to be an object, got null',
  ]);
});

test('unknown names and __proto__ are there to the letter, without a report', () => {
  const json = '{"version":1,"layout":{"__proto__":{"a":1},"constructor":{"b":[null]}},"later":[1]}';
  const { text, errors } = read(JSON.parse(json));
  expect([JSON.stringify(text), errors]).toEqual([json, []]);
});
