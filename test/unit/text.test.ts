import { expect, test } from 'vitest';
import { isShownText, translate } from '../../src/text.ts';

const texts = { 'Matches: {count}': 'Wyniki: {count}', Close: 'Zamknij' };

test('the translation, or the English text without one', () => {
  expect(translate({ texts }, 'Close')).toBe('Zamknij');
  expect(translate({ texts }, 'Reset')).toBe('Reset');
  expect(translate({ locale: 'de' }, 'Close')).toBe('Close');
  expect(translate(undefined, 'Close')).toBe('Close');
});

test('fills in values, and leaves a placeholder without a value as it is', () => {
  expect(translate({ texts }, 'Matches: {count}', { count: 12 })).toBe('Wyniki: 12');
  expect(translate(undefined, '{a} of {b}, {a}', { a: 1, b: 0 })).toBe('1 of 0, 1');
  expect(translate(undefined, '{a} of {b}', { a: 1 })).toBe('1 of {b}');
  for (const none of [undefined, null as never]) {
    expect(translate(undefined, 'Matches: {count}', none)).toBe('Matches: {count}');
  }
});

test('keys and values that mean something to JavaScript are plain text', () => {
  for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    expect(translate({ texts }, key)).toBe(key);
    expect(translate({}, `{${key}}`, { other: 1 })).toBe(`{${key}}`);
  }
  expect(translate(undefined, '{a} {b}', { a: "$& $1 $' {b}", b: 'x' })).toBe("$& $1 $' {b} x");
});

test('a translation that is no text counts as missing, and an empty one too: "Not live" cannot be turned off', () => {
  const broken = { Close: null, Reset: 5, Retry: undefined, 'Not live': '', Loading: ' ' } as unknown as Record<
    string,
    string
  >;
  for (const key of Object.keys(broken)) {
    expect(translate({ texts: broken }, key)).toBe(key);
  }
  expect(translate({ texts: null as never }, 'Close')).toBe('Close');
});

test('a text that can be shown has a text, and values that can be written into it', () => {
  for (const fine of [{ text: '' }, { text: 'a', values: { size: 5, name: 'b' } }, { text: 'a', values: null }]) {
    expect(isShownText(fine)).toBe(true);
  }
  const values = ['b', 5, { size: null }, { size: 5, when: {} }];
  for (const wrong of [null, undefined, 'a', {}, { text: 5 }, ...values.map((each) => ({ text: 'a', values: each }))]) {
    expect(isShownText(wrong), JSON.stringify(wrong)).toBe(false);
  }
});
