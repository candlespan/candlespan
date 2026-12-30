import { expect, test } from 'vitest';
import { readHex, toHex, toHsv } from '../../../src/controls/color-picker/hsv.ts';

test.each([
  ['#ff0000', 0, 100, 100],
  ['#00ff00', 120, 100, 100],
  ['#0000ff', 240, 100, 100],
  ['#ff00ff', 300, 100, 100],
  ['#ffffff', 0, 0, 100],
  ['#000000', 0, 0, 0],
  ['#808000', 60, 100, 50],
])('%s there and back', (hex, hue, saturation, brightness) => {
  expect(toHsv(hex)).toEqual({ hue, saturation, brightness });
  expect(toHex({ hue, saturation, brightness })).toBe(hex);
});

test('a red with a little blue has a hue below 360, and a gray keeps the hue of before', () => {
  expect(toHsv('#ff0001').hue).toBe(0);
  expect(toHsv('#ff0011').hue).toBe(356);
  const was = { hue: 217, saturation: 76, brightness: 96 };
  expect(toHsv('#808080', was)).toEqual({ hue: 217, saturation: 0, brightness: 50 });
  expect(toHsv('#000000', was)).toEqual({ hue: 217, saturation: 76, brightness: 0 });
});

test('what can be typed for a color', () => {
  expect(['#AABBCC', ' aabbcc ', 'abc', '#ABC'].map(readHex)).toEqual(Array(4).fill('#aabbcc'));
  expect(['', '#', 'ab', 'abcd', 'red', '#aabbccdd', 'gggggg'].map(readHex)).toEqual(Array(7).fill(null));
});
