import { expect, test } from 'vitest';
import { inPercent, reasonAgainst, reasonInForm, type Field } from '../../../src/controls/inputs.ts';

const same = (text: string, values: object = {}) =>
  text.replace(/\{(\w+)\}/g, (_, name) => String((values as never)[name]));
const reason = (field: object, value: unknown) =>
  reasonAgainst({ label: 'Any', default: 0, ...field } as Field, value, same);

test.each([
  [
    'number',
    { min: 0, max: 5 },
    [0, 2.5, 5],
    { 'Not a number': [Number.NaN, Infinity, '5', null], 'At least 0': [-1], 'At most 5': [5.1] },
  ],
  ['integer', { min: 1 }, [1, 7], { 'Whole numbers only': [2.5], 'At least 1': [0], 'Not a number': [undefined] }],
  ['color', {}, ['#e0a030', '#E0A030'], { 'Not a color like #e0a030': ['#e0a03', 'red', 5, ' #e0a030'] }],
  ['switch', {}, [true, false], { 'Not true or false': [1, 'true', null] }],
  [
    'choice',
    { options: ['solid', 'dashed'] },
    ['solid', 'dashed'],
    { 'Not one of solid, dashed': ['dots', undefined, 0] },
  ],
  [
    'text',
    { max: 40 },
    ['', 'x'.repeat(40)],
    { 'Not a text': [5, null], 'Longer than 40 characters': ['x'.repeat(41)] },
  ],
  ['source', {}, ['open', 'mean'], { 'Not one of open, high, low, close, median, typical, mean': ['volume', 1] }],
])('%s: what fits, and the reason for what does not', (type, rest, fits, reasons) => {
  for (const value of fits) {
    expect(reason({ type, ...rest }, value)).toBeNull();
  }
  for (const [text, values] of Object.entries(reasons)) {
    for (const value of values) {
      expect(reason({ type, ...rest }, value)).toBe(text);
    }
  }
});

test('a text has at most 200 characters without a limit of its own, and a type that nobody knows takes nothing', () => {
  expect(reason({ type: 'text' }, 'x'.repeat(200))).toBeNull();
  expect(reason({ type: 'text' }, 'x'.repeat(201))).toBe('Longer than 200 characters');
  expect(reason({ type: 'slider' }, 1)).toBe('"slider" is no type of a field');
});

test('a limit that is NaN lets nothing through', () => {
  expect(reason({ type: 'number', min: Number.NaN }, 1)).toBe('At least NaN');
  expect(reason({ type: 'number', max: Number.NaN }, 1)).toBe('At most NaN');
  expect(reason({ type: 'text', max: Number.NaN }, 'a')).toBe('Longer than NaN characters');
});

test('what a trader can type goes through text, the rest does not', () => {
  const upper = (field: object, value: unknown) => reasonAgainst(field as Field, value, (text) => text.toUpperCase());
  expect(upper({ type: 'number', max: 1 }, 2)).toBe('AT MOST {MAX}');
  expect(upper({ type: 'color' }, 2)).toBe('NOT A COLOR LIKE #E0A030');
  expect(upper({ type: 'switch' }, 2)).toBe('Not true or false');
});

test('a share is read as a percentage by a trader, and its limits for the page stay numbers', () => {
  const share: Field = { type: 'percent', label: 'Height', default: 0.2, min: 0.01, max: 1 };
  expect([0.2, 0.07, 0.55, 1.1, 0.125].map(inPercent)).toEqual([20, 7, 55, 110, 12.5]);
  expect([reasonInForm(share, 3, same), reasonInForm(share, 0, same), reasonInForm(share, 0.5, same)]).toEqual([
    'At most 100%',
    'At least 1%',
    null,
  ]);
  expect([reasonInForm(share, NaN, same), reasonAgainst(share, 3, same)]).toEqual(['Not a number', 'At most 1']);
  expect(reasonInForm({ ...share, type: 'number' }, 3, same)).toBe('At most 1');
});
