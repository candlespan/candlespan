import { expect, test } from 'vitest';
import type { IndicatorsApi } from '../../../src/indicators.ts';
import { defineIndicator, type InputDefinitions } from '../../../src/indicators/define.ts';
import { checkedLater, runInputs, type LaterAnswer, type LaterIndicator } from '../../../src/indicators/later.ts';
import { fakeLater, windowSum } from '../../helpers/fake-later.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

test('the same object gives the same copy, another object with the same content another one', () => {
  const { study } = fakeLater();
  const copy = checkedLater(study);
  expect(checkedLater(study)).toBe(copy);
  expect(checkedLater({ ...study })).not.toBe(copy);
});

test('nobody can change the copy, and it has everything of the study', () => {
  const credit = { text: 'by {name}', values: { name: 'ACME' } };
  const { study } = fakeLater({ credit, lag: 0, levels: [1], range: { min: 0, max: 1 }, decimals: 2 });
  const { run, ...data } = checkedLater(study);
  expect(data).toEqual((({ run, ...data }) => data)(study));
  const { inputs, plots, levels, range } = data;
  for (const part of [
    checkedLater(study),
    inputs,
    inputs.length,
    plots,
    plots.value,
    levels,
    range,
    data.credit,
    data.credit!.values,
  ]) {
    expect(Object.isFrozen(part)).toBe(true);
  }
  credit.values.name = 'Other';
  expect(data.credit!.values).toEqual({ name: 'ACME' });
});

const { inputs, plots } = fakeLater().study;
const wrong: [title: string, change: object, message: string][] = [
  ['no run', { run: undefined }, 'needs the function run'],
  ['a run that is no function', { run: {} }, 'needs the function run'],
  ['runs "tick"', { runs: 'tick' }, 'can have runs "close" or "price", not "tick"'],
  ['lag 1001', { lag: 1001 }, 'cannot have a lag of 1001'],
  ['lag -1', { lag: -1 }, 'cannot have a lag of -1'],
  ['lag NaN', { lag: NaN }, 'cannot have a lag of NaN'],
  ['a lag that is a text', { lag: '500' }, 'cannot have a lag of 500'],
  ['a credit that is a text', { credit: 'ACME' }, 'has a credit without a text'],
  ['a credit without a text', { credit: { values: {} } }, 'has a credit without a text'],
  [
    'a credit whose value is an object',
    { credit: { text: 'by {name}', values: { name: {} } } },
    'has a credit without a text',
  ],
  ['a credit whose values are none', { credit: { text: 'by {name}', values: 5 } }, 'has a credit without a text'],
  ['a credit that is null', { credit: null }, 'has a credit without a text'],
  ['no plots', { plots: {} }, 'has no plots'],
  [
    'an unknown color input',
    { plots: { value: { type: 'line', color: 'colour' } } },
    'plot "value" needs a color input, "colour" is none',
  ],
  // As JSON can have it.
  [
    'an input that is null',
    { inputs: { ...inputs, length: null } },
    'has the input "length" of the unknown type "undefined", the types are integer, number, color, switch, choice, source',
  ],
  ['a plot that is null', { plots: { value: null } }, 'has the plot "value" of an unknown type'],
  ['levels that are null', { levels: null }, 'has levels that are no list'],
  ['levels that are a text', { levels: '30, 70' }, 'has levels that are no list'],
  [
    'a default that is not allowed',
    { inputs: { ...inputs, length: { ...inputs.length, default: 0 } } },
    'has defaults that are not allowed: length (At least 1)',
  ],
  [
    'defaults that validate refuses',
    { validate: () => 'The first one has to be smaller' },
    'has defaults that are not allowed: The first one has to be smaller',
  ],
  ['a validate that is no function', { validate: 'no' }, 'has a "validate" that is no function'],
  ['a read that is no function', { read: 5 }, 'has a "read" that is no function'],
];
for (const [title, change, message] of wrong) {
  test(`what cannot work: ${title}`, () => {
    const { study } = fakeLater(change);
    expect(() => checkedLater(study)).toThrow(RangeError);
    expect(() => checkedLater(study)).toThrow(`Indicator "flow": ${message}`);
  });
}

test('what can be left out, and the ends of a lag', () => {
  for (const change of [
    { runs: undefined },
    { runs: 'close' },
    { lag: 1000 },
    { credit: { text: 'study' } },
    { credit: { text: '{a}', values: { a: 1 } } },
  ] as const) {
    expect(checkedLater(fakeLater(change).study)).toMatchObject(change);
  }
});

test('an instance of a class works, with everything it reaches through `this`', async () => {
  class Base {
    readonly #answer: LaterAnswer = { type: 'more', bars: 7 };
    get inputs(): InputDefinitions {
      return inputs;
    }
    async run() {
      return this.#answer;
    }
  }
  class Own extends Base implements LaterIndicator {
    readonly id = 'own';
    readonly name = 'Own';
    readonly pane = 'main';
    readonly plots = plots;
  }
  const { run, ...own } = checkedLater(new Own());
  expect(own).toMatchObject({ id: 'own', name: 'Own', pane: 'main', inputs, plots });
  const { signal } = new AbortController();
  expect(await run({ bars: [], inputs: {}, complete: true, symbol: {} as never, interval: '1m' }, signal)).toEqual({
    type: 'more',
    bars: 7,
  });
});

test('defineIndicator takes one with run, and gives the same copy as `available` makes of it', () => {
  const { study } = fakeLater({ validate: ({ length }) => (length === 4 ? 'not 4' : null) });
  const mine = defineIndicator(study);
  expect([mine.run instanceof Function, Object.isFrozen(mine), mine]).toEqual([true, true, checkedLater(study)]);
  expect(() => defineIndicator({ ...study, lag: 5000 })).toThrow('Indicator "flow": cannot have a lag of 5000');
  const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'flow' }] }));
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  expect(() => api.add({ id: 'flow', inputs: { length: 4 } })).toThrow('"flow" does not take these inputs: not 4');
  expect(() => api.change(api.active[0]!, { inputs: { length: 4 } })).toThrow('not 4');
  expect(chart.errors).toEqual([]);
});

test('a run gets numbers and no color', () => {
  expect(runInputs(fakeLater().study)).toEqual(['length', 'width']);
});

test('the double: another bar, place, volume or `closed` gives another number', () => {
  const bars = barsOf([1, 2, 3, 4]).map((bar, i) => ({ ...bar, volume: i === 1 ? 250 : undefined }));
  const sums = (all: typeof bars, known?: number) => windowSum({ bars: all, inputs: { length: 3 }, known });
  // The third one: 1*1 + 2*2 + 3*3, 0.25 for the volume, 0.5 because it is closed. The last one is still open.
  expect(sums(bars)).toEqual({ type: 'values', values: { value: [1.5, 5.75, 14.75, 20.25] }, from: 0, warmup: 2 });
  expect(sums(bars, 2)).toEqual({ type: 'values', values: { value: [14.75, 20.25] }, from: 2, warmup: 2 });
  const closed = bars.map((bar, i) => (i === 3 ? { ...bar, closed: true } : bar));
  expect(sums(closed, 3)).toMatchObject({ values: { value: [20.75] } });
});

test('the double: its calls are answered or fail when the test says so', async () => {
  const { study, calls } = fakeLater();
  const { signal } = new AbortController();
  const request = {
    bars: barsOf([5]),
    inputs: { length: 3 },
    complete: true,
    symbol: {} as never,
    interval: '1m',
  } as const;
  const [own, other, failed] = [1, 2, 3].map(() => study.run(request, signal));
  expect(calls.map((call) => [call.request, call.signal])).toEqual(Array(3).fill([request, signal]));
  calls[2]!.fail(new Error('down'));
  calls[1]!.answer(5);
  calls[0]!.answer();
  expect([await own, await other]).toEqual([windowSum(request), 5]);
  await expect(failed).rejects.toThrow('down');
});
