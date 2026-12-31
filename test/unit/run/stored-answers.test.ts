import { expect, test } from 'vitest';
import { LIBRARY } from '../../../src/run/library.ts';
import { scriptBar } from '../../../src/run/script-bar.ts';
import { CALENDAR, compile, run } from '../../helpers/scripts/program.ts';
import { firstOther, storedAnswers } from '../../helpers/scripts/stored-answers.ts';

const { bars, programs } = storedAnswers();
const own = bars.map(({ time, open, high, low, close, volume = NaN }) =>
  scriptBar(time, open, high, low, close, volume, true, CALENDAR(time, NaN)),
);

test('the functions give the stored answers of format 1, bit by bit', () => {
  for (const { code, values } of programs) {
    const walked = run(compile(code), own);
    if ('problem' in walked) {
      throw new Error(JSON.stringify(walked.problem));
    }
    expect(firstOther(values, walked.values)).toBeNull();
  }
});

test('every function is in the programs', () => {
  expect(
    Object.keys(LIBRARY).filter((name) => !programs.some(({ code }) => code.includes(`library.${name}(`))),
  ).toEqual([]);
});

test('the last bit of one number is noticed', () => {
  expect(firstOther({ a: [null, 0.3] }, { a: [NaN, 0.1 + 0.2] })).toBe('a at bar 1: 0.30000000000000004 and not 0.3');
});
