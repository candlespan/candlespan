import { expect, test } from 'vitest';
import { defineIndicator, sma, type InputValues } from '../../../src/indicators.ts';
import { fitInputs } from '../../../src/indicators/fit-inputs.ts';

const defaults = { length: 20, color: sma.inputs.color.default, width: 1.5 };

test('what fits stays. Out of range, of another type, a name that is gone and what is no object take the defaults', () => {
  const cases: [saved: unknown, fit: InputValues, lost: string[]][] = [
    [{ length: 7 }, { length: 7 }, []],
    [{ length: 7, width: 0 }, { length: 7 }, ['width']],
    [{ length: '7', color: '#112233' }, { color: '#112233' }, ['length']],
    [{ length: 7, gone: 1, toString: 5 }, { length: 7 }, ['gone', 'toString']],
    [{ length: null }, {}, ['length']],
    ...[undefined, null, 5, 'length'].map((saved): [unknown, InputValues, string[]] => [saved, {}, []]),
    [[7], {}, ['0']],
  ];
  for (const [saved, fit, lost] of cases) {
    const fitted = fitInputs(sma, saved);
    expect([fitted.values, Object.keys(fitted.lost)], JSON.stringify(saved)).toEqual([{ ...defaults, ...fit }, lost]);
  }
});

test('each number fits, and not all of them together: all defaults', () => {
  const pair = defineIndicator({ ...sma, id: 'pair', validate: ({ length }) => (length === 13 ? 'not 13' : null) });
  expect(fitInputs(pair, { length: 13, width: 3 })).toEqual({ values: defaults, lost: { '': 'not 13' } });
});

test('read: an input with a new name keeps what was saved under the old one, and the old name is not lost', () => {
  const next = defineIndicator({
    ...sma,
    id: 'next',
    read: (saved) => ({ ...saved, length: saved.period ?? saved.length }),
  });
  expect(fitInputs(next, { period: 7, width: 2 })).toEqual({ values: { ...defaults, length: 7, width: 2 }, lost: {} });
  expect(fitInputs(next, { length: 9 })).toEqual({ values: { ...defaults, length: 9 }, lost: {} });
  expect(fitInputs(next, { period: 0 })).toEqual({ values: defaults, lost: { length: 'At least 1' } });
  const wrong = defineIndicator({ ...sma, id: 'wrong', read: () => null as never });
  expect(fitInputs(wrong, { length: 9 }).values).toEqual(defaults);
});
