import { describe, expect, test } from 'vitest';
import {
  checkInputs,
  defineIndicator,
  type Indicator,
  type InputDefinition,
  type InputValues,
} from '../../../src/indicators/define.ts';
import { macd, sma } from '../../../src/indicators.ts';
import { translate } from '../../../src/text.ts';
import type { Bar } from '../../../src/types.ts';
import { about, barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const english = (text: string, values?: Record<string, string | number>) => translate(undefined, text, values);

const length: InputDefinition = { type: 'integer', label: 'Length', default: 20, min: 1, max: 500 };
const color: InputDefinition = { type: 'color', label: 'Color', default: '#e0a030' };
const width: InputDefinition = { type: 'number', label: 'Line width', default: 1.5, min: 0.5 };

const good: Indicator = {
  id: 'mine',
  name: 'Mine',
  inputs: { length, color, width },
  warmup: () => 0,
  pane: 'own',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate: (bars) => ({ value: bars.map(({ close }) => close) }),
};

describe('defineIndicator', () => {
  test('takes a definition that works', () => {
    const { warmup, calculate, ...data } = good;
    const mine = defineIndicator(good);
    expect(mine).toMatchObject(data);
    expect([mine.warmup({}, about()), mine.calculate(barsOf([5]), {}, about()), mine.validate]).toEqual([
      warmup({}, about()),
      { value: [5] },
      undefined,
    ]);
    defineIndicator({ ...good, plots: { value: { type: 'line', color: 'color' }, sum: { type: 'columns' } } });
    expect(defineIndicator({ ...good, keywords: ['MA'], icon: 'M4 12h16' })).toMatchObject({
      keywords: ['MA'],
      icon: 'M4 12h16',
    });
    defineIndicator({ ...good, range: { min: 0, max: 100 }, levels: [30, 70], decimals: 0 });
    defineIndicator({ ...good, plots: { value: { type: 'line', color: 'color', width: 'length' } }, decimals: 20 });
    defineIndicator({
      ...good,
      inputs: { color, any: { type: 'number', label: 'Any', default: -2.5 } },
      plots: { a: { type: 'columns' } },
    });
  });

  test('an instance of a class works, with everything it reaches through `this`', () => {
    class Base {
      readonly #half = 0.5;
      get inputs() {
        return good.inputs;
      }
      warmup() {
        return this.#half * 4;
      }
      validate({ length }: { length: number }) {
        return length < this.#half * 10 ? 'too short' : null;
      }
    }
    class Own extends Base implements Indicator {
      readonly id = 'own';
      readonly name = 'Own';
      readonly pane = 'main';
      readonly plots = good.plots;
      calculate(bars: readonly Bar[]) {
        return { value: bars.map(({ close }) => this.scaled(close)) };
      }
      private scaled(close: number) {
        return close / this.warmup();
      }
    }
    const chart = new IndicatorChart(
      indicators({ available: [new Own() as unknown as Indicator], initial: [{ id: 'own' }] }),
    );
    expect(chart.frame({ bars: barsOf([2, 4, 6]) })[0]!.layers[0]).toMatchObject({ texts: ['$3'], history: 2 });
    const own = defineIndicator(new Own() as unknown as Indicator);
    expect(checkInputs(own, { length: 4 }, english)).toEqual({ errors: { '': 'too short' } });
    expect(chart.errors).toEqual([]);
  });

  const line = (change: object) => ({ plots: { value: { type: 'line', color: 'color', ...change } } });
  const input = (change: object) => ({ inputs: { ...good.inputs, length: { ...length, ...change } } });
  const broken: Record<string, object> = {
    'a default below min': input({ default: 0 }),
    'a default above max': input({ default: 501 }),
    'a default that is not whole': input({ default: 2.5 }),
    'a default that is no number': input({ default: '20' }),
    'no default': input({ default: undefined }),
    'a min that is no number': input({ min: NaN }),
    'an unknown type of input': input({ type: 'text' }),
    'a choice without options': input({ type: 'choice', options: [], default: 'a' }),
    'a choice whose options are no list': input({ type: 'choice', options: 'ab', default: 'a' }),
    'an option twice': input({ type: 'choice', options: ['a', 'a'], default: 'a' }),
    'an option that is no text': input({ type: 'choice', options: ['a', 1], default: 'a' }),
    'an option without a letter': input({ type: 'choice', options: ['a', ''], default: 'a' }),
    'a default that is no option': input({ type: 'choice', options: ['a', 'b'], default: 'c' }),
    'a label for no option': input({ type: 'choice', options: ['a'], default: 'a', labels: { b: 'B' } }),
    'a label that is no text': input({ type: 'choice', options: ['a'], default: 'a', labels: { a: {} } }),
    'a switch that is a number': input({ type: 'switch', default: 1 }),
    'a price that no bar has': input({ type: 'source', default: 'volume' }),
    'an input without a label': input({ label: '' }),
    'a color that is no #rrggbb': { inputs: { ...good.inputs, color: { ...color, default: 'red' } } },
    'a short color': { inputs: { ...good.inputs, color: { ...color, default: '#e0a' } } },
    'defaults that validate refuses': { validate: () => 'never' },
    'a plot with an unknown color input': line({ color: 'colour' }),
    'a plot whose color is a number': line({ color: 'length' }),
    'a plot with an unknown width input': line({ width: 'thickness' }),
    'a plot whose width is a color': line({ width: 'color' }),
    'a plot that scales by a word': line({ scales: 'no' }),
    'columns that do not scale': { plots: { value: { type: 'columns', scales: false } } },
    'a fill between plots that are not there': { fills: [{ between: ['value', 'other'], color: 'color' }] },
    'a fill with one plot': { fills: [{ between: ['value'], color: 'color' }] },
    'a fill whose color is a number': { fills: [{ between: ['value', 'value'], color: 'length' }] },
    'a fill whose second color is a number': {
      fills: [{ between: ['value', 'value'], color: 'color', below: 'length' }],
    },
    'a fill whose opacity is a color': { fills: [{ between: ['value', 'value'], color: 'color', opacity: 'color' }] },
    'fills that are no list': { fills: {} },
    'a description that is no text': { description: 5 },
    'keywords that are no list': { keywords: 'MA' },
    'a keyword that is no text': { keywords: ['MA', 5] },
    'an empty icon': { icon: '' },
    'an icon that is no path': { icon: {} },
    'a field that nobody knows': { keyword: ['MA'] },
    'a group that is no text': { group: {} },
    'columns whose color is a number': { plots: { value: { type: 'columns', color: 'length' } } },
    'points without a color': { plots: { value: { type: 'points' } } },
    'a line ahead and back': line({ ahead: 1, back: 1 }),
    'a line 0 bars ahead': line({ ahead: 0 }),
    'a line 501 bars back': line({ back: 501 }),
    'a line half a bar back': line({ back: 0.5 }),
    'a shift by an input that is none': line({ back: 'shift' }),
    'a shift by a color': line({ back: 'color' }),
    'a shift by an input without limits': { ...input({ min: undefined }), ...line({ back: 'length' }) },
    'an unknown type of plot': line({ type: 'area' }),
    'no plots': { plots: {} },
    'no id': { id: '' },
    'an id that is no text': { id: 5 },
    'no name': { name: undefined },
    'a name that is no text': { name: 5 },
    'a read that is no function': { read: {} },
    'no calculate': { calculate: undefined },
    'no warmup': { warmup: undefined },
    'an unknown pane': { pane: 'below' },
    'a range upside down': { range: { min: 100, max: 0 } },
    'a range without an end': { range: { min: 0, max: Infinity } },
    'a range without a height': { range: { min: 5, max: 5 } },
    'a range that no axis can have': { range: { min: 0, max: 1e100 } },
    'a range of texts': { range: { min: '0', max: '5' } },
    'a range with one end': { range: { min: 0 } },
    'an input named __proto__': {
      inputs: JSON.parse(JSON.stringify({ ...good.inputs, PROTO: color }).replace('PROTO', '__proto__')),
    },
    'a plot named __proto__': { plots: JSON.parse('{ "__proto__": { "type": "line", "color": "color" } }') },
    'a label that is an object': input({ label: { a: 1 } }),
    'a limit that is a text': input({ min: '1' }),
    'a limit that is null': input({ max: null }),
    // Whatever limits the input has: a frame cannot be drawn with it.
    'an opacity of 500 percent': {
      inputs: { ...good.inputs, opacity: { type: 'number', label: 'Opacity', default: 500 } },
      fills: [{ between: ['value', 'value'], color: 'color', opacity: 'opacity' }],
    },
    'a line of 1e300 pixels': {
      inputs: { ...good.inputs, width: { type: 'number', label: 'Width', default: 1e300, max: 1e301 } },
      ...line({ width: 'width' }),
    },
    'a line of -5 pixels': {
      inputs: { ...good.inputs, width: { type: 'number', label: 'Width', default: -5 } },
      ...line({ width: 'width' }),
    },
    'a range that no axis can have, below 0': { range: { min: -1e100, max: 0 } },
    'a level that is no number': { levels: [30, NaN] },
    'decimals that no number has': { decimals: 21 },
    'negative decimals': { decimals: -1 },
    'half a decimal': { decimals: 1.5 },
  };
  for (const [title, change] of Object.entries(broken)) {
    test(`rejects a definition that cannot work: ${title}`, () => {
      expect(() => defineIndicator({ ...good, ...change } as Indicator)).toThrow(/^Indicator "/);
      // Also one that never went through defineIndicator, as in plain JavaScript.
      expect(() => indicators({ available: [{ ...good, ...change } as Indicator] })).toThrow(/^Indicator "/);
    });
  }

  test('in the main pane, range, levels and decimals would do nothing', () => {
    defineIndicator({ ...good, pane: 'main' });
    for (const own of [{ range: { min: 0, max: 1 } }, { levels: [1] }, { decimals: 1 }]) {
      expect(() => defineIndicator({ ...good, ...own, pane: 'main' })).toThrow('only in an own pane');
    }
  });

  test('the message names the indicator and what is wrong', () => {
    expect(() => defineIndicator({ ...good, ...line({ color: 'colour' }) } as Indicator)).toThrow(
      'Indicator "mine": plot "value" needs a color input, "colour" is none',
    );
    expect(() => defineIndicator({ ...good, ...input({ default: 0 }) } as Indicator)).toThrow(
      /"mine".*length.*At least 1/,
    );
  });

  test('a typo in the name of a field is found, and an instance of a class can have fields of its own', () => {
    expect(() => defineIndicator({ ...good, discription: 'An average' } as Indicator)).toThrow(
      'Indicator "mine": has the unknown field "discription"',
    );
    const own = defineIndicator(Object.assign(Object.create({}), good, { cache: 5 }) as Indicator);
    expect(own).not.toHaveProperty('cache');
  });

  test('duplicate ids in available', () => {
    expect(() => indicators({ available: [sma, good, { ...good, name: 'Other' }] })).toThrow(
      '"mine" is in "available" twice',
    );
    indicators({ available: [sma, good] });
  });

  test('a definition cannot be changed any more: all charts of a page share it', () => {
    const inputs = { length: { ...length } as { default: number }, color, width } as unknown as Indicator['inputs'];
    const mine = defineIndicator({ ...good, inputs, range: { min: 0, max: 1 }, levels: [1] });
    (inputs.length as { default: number }).default = 0;
    expect(mine.inputs.length!.default).toBe(20);
    const { inputs: own, plots, range, levels } = mine;
    for (const part of [mine, own, own.length, plots, plots.value, range, levels])
      expect(Object.isFrozen(part)).toBe(true);
  });

  test('a choice keeps the words that a trader reads for its options', () => {
    const labels = { fast: 'Every price', slow: 'Every bar' };
    const mode = { type: 'choice', label: 'Mode', options: ['fast', 'slow'], labels, default: 'fast' } as const;
    const mine = defineIndicator({ ...good, inputs: { ...good.inputs, mode, plain: { ...mode, labels: undefined } } });
    labels.slow = 'Other';
    expect(mine.inputs.mode).toEqual({ ...mode, labels: { fast: 'Every price', slow: 'Every bar' } });
    expect(mine.inputs.plain).toEqual({ ...mode, labels: undefined });
  });
});

describe('checkInputs', () => {
  const mine = defineIndicator(good);
  const check = (inputs: object) => checkInputs(mine, inputs as Record<string, number>, english);
  const defaults = { length: 20, color: '#e0a030', width: 1.5 };

  test('ids, labels and values of checkInputs: what is missing takes its default', () => {
    expect(check({})).toEqual({ values: defaults });
    expect(check({ length: undefined })).toEqual({ values: defaults });
    expect(check({ length: 50, color: '#AABBCC', width: 0.5 })).toEqual({
      values: { length: 50, color: '#AABBCC', width: 0.5 },
    });
    expect(check({ length: 1 })).toEqual({ values: { ...defaults, length: 1 } });
    expect(check({ length: 500 })).toEqual({ values: { ...defaults, length: 500 } });
  });

  const refused: [object, object][] = [
    [{ length: 0 }, { length: 'At least 1' }],
    [{ length: 501 }, { length: 'At most 500' }],
    [{ length: 2.5 }, { length: 'Whole numbers only' }],
    [{ length: '50' }, { length: 'Not a number' }],
    [{ length: NaN }, { length: 'Not a number' }],
    [{ width: Infinity }, { width: 'Not a number' }],
    // What NaN is after JSON.
    [{ length: null }, { length: 'Not a number' }],
    [{ color: 'red' }, { color: 'Not a color like #e0a030' }],
    [{ color: 'x#e0a030' }, { color: 'Not a color like #e0a030' }],
    [{ color: '#e0a0301' }, { color: 'Not a color like #e0a030' }],
    [{ color: 5 }, { color: 'Not a color like #e0a030' }],
    [{ color: ['#e0a030'] }, { color: 'Not a color like #e0a030' }],
    [{ lenght: 50 }, { lenght: 'Unknown setting' }],
    [{ constructor: 5 }, { constructor: 'Unknown setting' }],
    [
      { length: 0, color: 'x', width: 1 },
      { length: 'At least 1', color: 'Not a color like #e0a030' },
    ],
  ];
  for (const [inputs, errors] of refused) {
    test(`refuses ${JSON.stringify(inputs)} ${Object.values(inputs).map(String)}`, () => {
      expect(check(inputs)).toEqual({ errors });
    });
  }

  test('a trader cannot type a width or an opacity that no frame can be drawn with, although the input has no limits', () => {
    const plain = (label: string, value: number) => ({ type: 'number', label, default: value }) as const;
    const free = defineIndicator({
      ...good,
      inputs: { color, wide: plain('Width', 2), strong: plain('Opacity', 20), other: plain('Other', 1) },
      plots: { value: { type: 'line', color: 'color', width: 'wide' }, low: { type: 'line', color: 'color' } },
      fills: [{ between: ['value', 'low'], color: 'color', opacity: 'strong' }],
    } as Indicator);
    const reasons = (inputs: InputValues) => checkInputs(free, inputs, english);
    expect(reasons({ wide: 51, strong: 500, other: 1e300 })).toEqual({
      errors: { wide: 'At most 50', strong: 'At most 100' },
    });
    expect(reasons({ wide: -1, strong: -1 })).toEqual({ errors: { wide: 'At least 0', strong: 'At least 0' } });
    expect(reasons({ wide: 50, strong: 100 })).toHaveProperty('values.strong', 100);
    // One input for both has the smaller limit.
    const both = defineIndicator({
      ...free,
      fills: [{ between: ['value', 'low'], color: 'color', opacity: 'wide' }],
    } as Indicator);
    expect(checkInputs(both, { wide: 51 }, english)).toEqual({ errors: { wide: 'At most 50' } });
  });

  test('MACD: fast must be shorter than slow. A reason of validate goes through text() too', () => {
    const polish = (text: string) => `pl ${text}`;
    const reason = 'The fast length has to be below the slow one';
    expect(checkInputs(macd, { fast: 30 }, english)).toEqual({ errors: { '': reason } });
    expect(checkInputs(macd, { fast: 26 }, polish)).toEqual({ errors: { '': `pl ${reason}` } });
    expect(checkInputs(macd, { fast: 25 }, english)).toHaveProperty('values.fast', 25);
    // Not asked about values that are wrong by themselves.
    expect(checkInputs(macd, { fast: 0, slow: 0 }, english)).toEqual({
      errors: { fast: 'At least 1', slow: 'At least 1' },
    });
  });

  test('nobody can change the values: the code of an indicator gets them again and again', () => {
    expect(Object.isFrozen((check({}) as { values: object }).values)).toBe(true);
  });
});

test('the options of a choice are those of the definition, whatever the page does with its list', () => {
  const options = ['simple', 'fast'];
  const kind = { type: 'choice', label: 'Kind', options, default: 'fast' } as const;
  const { inputs } = defineIndicator({
    ...{
      id: 'a',
      name: 'A',
      pane: 'main',
      plots: { value: { type: 'columns' } },
      warmup: () => 0,
      calculate: () => ({}),
    },
    inputs: { kind },
  } as unknown as Indicator);
  options.push('other');
  expect(inputs.kind).toMatchObject({ options: ['simple', 'fast'] });
  expect(Object.isFrozen((inputs.kind as typeof kind).options)).toBe(true);
});
