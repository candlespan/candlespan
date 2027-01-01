import { expect, test } from 'vitest';
import { defineChartType, type ChartTypeDefinition } from '../../../src/chart-types/define.ts';
import {
  readChoice,
  startingChoice,
  withOptions,
  type ChartTypeLiveOptions,
  type ChartTypeOptions,
} from '../../../src/chart-types/options.ts';

const layer = () => ({ draw() {} });
const candles = defineChartType({ id: 'candles', name: 'Candles', layer: null });
const line = defineChartType({ id: 'line', name: 'Line', layer });
const available = [candles, line];

test('each wrong option throws with its message', () => {
  const [color, lineWidth] = ['"color" must be a CSS color as a text', '"lineWidth" must be from 0.5 to 10'];
  const wrong: [unknown, ErrorConstructor, string][] = [
    [null, TypeError, 'options must be an object'],
    [undefined, TypeError, 'options must be an object'],
    ['line', TypeError, 'options must be an object'],
    [{ initial: 'line' }, TypeError, '"initial" is what a chart starts with, and cannot be updated. Use use()'],
    [{ colour: 'red' }, TypeError, 'unknown option "colour"'],
    [{ colour: undefined }, TypeError, 'unknown option "colour"'],
    [{ available: line }, TypeError, '"available" must be a list of chart types'],
    [{ available: undefined }, TypeError, '"available" must be a list of chart types'],
    [{ available: [] }, RangeError, '"available" is empty'],
    [{ available: [line, undefined] }, TypeError, '"available" has no chart type at place 1'],
    [{ available: ['line'] }, TypeError, '"available" has no chart type at place 0'],
    [{ onChange: 'save' }, TypeError, '"onChange" must be a function, got string'],
    [{ controls: 'no' }, TypeError, '"controls" must be a boolean, got string'],
    [{ color: 5 }, TypeError, `${color}, got number`],
    [{ color: '' }, TypeError, `${color}, got an empty one`],
    [{ lineWidth: 12 }, RangeError, `${lineWidth}, got 12`],
    [{ lineWidth: 0.4 }, RangeError, `${lineWidth}, got 0.4`],
    [{ lineWidth: NaN }, RangeError, `${lineWidth}, got NaN`],
    [{ lineWidth: '2' }, RangeError, `${lineWidth}, got 2`],
  ];
  for (const [options, Type, message] of wrong) {
    const call = () => withOptions({ available }, options as ChartTypeLiveOptions);
    expect(call).toThrow(new Type(`chartType: ${message}`));
  }
  expect(() => withOptions({}, {})).toThrow('chartType: "available" must be a list of chart types');
  // At the start `initial` is none of them, and hides none.
  const start = { available, initial: 'line', colour: 'red' };
  expect(() => withOptions({}, start)).toThrow(new TypeError('chartType: unknown option "colour"'));
  expect(() => withOptions({}, { available: [candles, line, { ...line }] })).toThrow(
    new RangeError('Chart type "line" is in "available" twice'),
  );
  expect(() => withOptions({}, { available: [{ id: 'acme/dots', name: '', layer }] })).toThrow(
    'Chart type "acme/dots": needs an id and a name',
  );
});

test('missing stays, undefined is the default', () => {
  const first = withOptions({}, { available });
  expect(first).toEqual({
    available: expect.any(Array),
    onChange: undefined,
    controls: true,
    place: 'end',
    color: undefined,
    lineWidth: 2,
  });
  expect(first.available.map(({ id }) => id)).toEqual(['candles', 'line']);
  const changes = { onChange() {}, controls: false, place: 'top', color: 'red', lineWidth: 3 } as const;
  const changed = withOptions(first, changes);
  expect(changed).toEqual({ ...first, ...changes });
  const same = withOptions(changed, {});
  expect(same).toEqual(changed);
  expect(same.available).toBe(first.available);
  const nothing = {
    onChange: undefined,
    controls: undefined,
    place: undefined,
    color: undefined,
    lineWidth: undefined,
  };
  expect(withOptions(changed, nothing)).toEqual(first);
  expect([0.5, 10].map((lineWidth) => withOptions(first, { lineWidth }).lineWidth)).toEqual([0.5, 10]);
});

test('a plain object in `available` is checked and frozen as by defineChartType', () => {
  const [own] = withOptions({}, { available: [{ id: 'acme/dots', name: 'Dots', layer }] }).available;
  expect(own).toMatchObject({ id: 'acme/dots', derived: false });
  expect(Object.isFrozen(own)).toBe(true);
  // And stays the same object then, so that a new list with it is not a new type.
  const first = withOptions({}, { available: [{ id: 'acme/dots', name: 'Dots', layer }] });
  expect(withOptions(first, { available: first.available }).available[0]).toBe(first.available[0]);
});

const NO_ID = 'needs the id of a chart type';

test('readChoice: an object with an id goes through, with fields that nobody knows', () => {
  for (const choice of [{ id: 'line', level: 5 }, { id: 'gone' }]) {
    expect(readChoice(choice)).toBe(choice);
  }
  for (const choice of ['line', {}, { id: 5 }, [], null, undefined]) {
    expect(() => readChoice(choice)).toThrow(new TypeError(NO_ID));
  }
});

const start = (initial: unknown, types: readonly ChartTypeDefinition[] = available) =>
  startingChoice(types, initial as ChartTypeOptions['initial']);

test('the start: an id, a choice, or the first type', () => {
  for (const initial of ['line', { id: 'line' }, { id: 'line', level: 5 }]) {
    expect(start(initial)).toEqual({ choice: { id: 'line' }, flaw: null });
  }
  expect(start(undefined)).toEqual({ choice: { id: 'candles' }, flaw: null });
  expect(start(undefined, [line, candles]).choice).toEqual({ id: 'line' });
});

test('the start: what does not fit has a reason', () => {
  // This one can be on offer later.
  const flaw = new RangeError('chartType: "acme/dots" is not available, so the chart starts with "candles"');
  for (const initial of ['acme/dots', { id: 'acme/dots' }]) {
    expect(start(initial)).toEqual({ choice: { id: 'acme/dots' }, flaw });
  }
  const because = (reason: string) => ({
    choice: { id: 'candles' },
    flaw: new Error(`chartType: "initial" cannot be used: ${reason}`),
  });
  for (const initial of [{}, 5, { id: 5 }, () => ({ id: 'line' })]) {
    expect(start(initial)).toEqual(because(NO_ID));
  }
  // Such as a draft of a state library, whose fields can no longer be read.
  const unreadable = {
    get id(): never {
      throw new Error('boom');
    },
  };
  expect(start(unreadable)).toEqual(because('boom'));
});
