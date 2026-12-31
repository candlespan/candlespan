import { expect, test } from 'vitest';
import type { Field } from '../../src/controls/inputs.ts';
import { changesOf, checkField } from '../../src/settings-check.ts';

const height = { type: 'number', label: 'Height', default: 0.2, min: 0, max: 1 } satisfies Field;
const table = { height, opacity: height };

test('changes by name: missing, undefined, and from a class', () => {
  expect(changesOf('volume', table, {})).toEqual([]);
  expect(changesOf('volume', table, { height: undefined })).toEqual([['height', undefined]]);
  class Mine {
    get height() {
      return 0.4;
    }
  }
  expect(changesOf('volume', table, new Mine())).toEqual([['height', 0.4]]);
});

test('a getter is read once', () => {
  let reads = 0;
  const changes = Object.defineProperty({}, 'height', { enumerable: true, get: () => ++reads });
  expect(changesOf('volume', table, changes)).toEqual([['height', 1]]);
  expect(reads).toBe(1);
});

test('no object, and a name that nobody knows', () => {
  for (const wrong of [null, 0.5, undefined]) {
    expect(() => changesOf('volume', table, wrong as never)).toThrow(
      new TypeError('volume: the settings have to be an object'),
    );
  }
  for (const name of ['colour', 'toString', 'constructor']) {
    expect(() => changesOf('volume', table, { [name]: 1 })).toThrow(new TypeError(`volume: unknown setting "${name}"`));
  }
});

test('a RangeError for the right type, else a TypeError', () => {
  const check = (value: unknown) => () => checkField('volume', 'height', height, value);
  expect(check(0.5)).not.toThrow();
  expect(check(1.01)).toThrow(new RangeError('volume: "height" cannot be 1.01: At most 1'));
  expect(check(Number.NaN)).toThrow(new RangeError('volume: "height" cannot be NaN: Not a number'));
  for (const wrong of ['0.2', null, true]) {
    expect(check(wrong)).toThrow(TypeError);
  }
});

test('a value that cannot be written as a text', () => {
  const check = () => checkField('volume', 'height', height, Object.create(null));
  expect(check).toThrow(TypeError);
  expect(check).toThrow('"height" cannot be unknown reason: Not a number');
});
