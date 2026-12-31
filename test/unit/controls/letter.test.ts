import { expect, test } from 'vitest';
import { letterOf } from '../../../src/controls/letter.ts';

test('the letter of a shortcut: by the place of the key only where the keyboard writes no Latin letters', () => {
  const letters = (...keys: [key: string, code: string][]) => keys.map(([key, code]) => letterOf({ key, code }));
  // Russian, Greek, Arabic, Hebrew, and Thai, where the key writes a mark above a letter.
  expect(
    letters(['я', 'KeyZ'], ['Я', 'KeyZ'], ['ζ', 'KeyZ'], ['ئ', 'KeyZ'], ['ד', 'KeyS'], ['\u0e31', 'KeyY']),
  ).toEqual(['z', 'z', 'z', 'z', 's', 'y']);
  // German, French, and what is no letter on Dvorak or one with an accent on bépo.
  expect(letters(['z', 'KeyY'], ['Y', 'KeyZ'], ['w', 'KeyZ'], [';', 'KeyZ'], ['à', 'KeyZ'])).toEqual([
    'z',
    'y',
    'w',
    ';',
    'à',
  ]);
  expect(letters(['Dead', 'KeyZ'], ['Escape', 'Escape'])).toEqual(['dead', 'escape']);
});
