import { expect, test } from 'vitest';
import { chartColors, clearColor, contrast, paintedHex } from '../../../src/controls/contrast.ts';
import { dark, light } from '../../../src/theme.ts';
import { readColor } from '../../helpers/read-color.ts';

const BLUE = '#3b82f6';

test('contrast goes from 1 to 21, in both directions', () => {
  const [black, white] = [readColor('#000000'), readColor('#ffffff')];
  expect(contrast(white, white)).toBe(1);
  expect(contrast(black, white)).toBeCloseTo(21, 0);
  expect(contrast(white, black)).toBe(contrast(black, white));
});

test('a color that is clear enough stays as it was given', () => {
  for (const theme of [dark, light]) {
    expect(chartColors(theme, readColor).clear(BLUE, 3)).toBe(BLUE);
  }
});

test('a faint one goes toward the text until its contrast is 3', () => {
  const theme = { ...dark, background: '#1e4fa3', text: '#ffffff' };
  const background = readColor(theme.background);
  expect(contrast(readColor(BLUE), background)).toBeLessThan(3);
  const clear = chartColors(theme, readColor).clear(BLUE, 3);
  expect(contrast(readColor(clear), background)).toBeGreaterThanOrEqual(3);
  // And no further: it is still blue.
  expect(contrast(readColor(clear), background)).toBeLessThan(4);
  // Where the text is no better, there is nothing else to try.
  expect(chartColors({ ...theme, text: '#2a5bb0' }, readColor).clear(BLUE, 3)).toBe('rgba(42, 91, 176, 1)');
});

test('a color has to be clear on every ground, and a translucent one counts as it is seen', () => {
  const [white, black] = [readColor('#ffffff'), readColor('#000000')];
  const theme = { text: black, background: white };
  expect(clearColor('#eeeeee', 3, [black], theme, readColor)).toBe('#eeeeee');
  expect(clearColor('#eeeeee', 3, [black, white], theme, readColor)).toBe('rgba(143, 143, 143, 1)');
  expect(clearColor('#000000', 3, [white], theme, readColor)).toBe('#000000');
  expect(clearColor('rgba(0, 0, 0, 0.1)', 3, [white], theme, readColor)).toBe('rgba(137, 137, 137, 1)');
});

test('muted is 74 % of the text on the background, and a translucent background is on black', () => {
  expect(chartColors(dark, readColor).muted).toBe('rgba(183, 183, 187, 1)');
  const translucent = { ...dark, background: 'rgba(255, 255, 255, 0.2)', text: 'rgba(255, 255, 255, 0.6)' };
  expect(chartColors(translucent, readColor).muted).toBe('rgba(141, 141, 141, 1)');
});

test('a color that cannot be painted throws', () => {
  expect(() => chartColors(dark, readColor).clear('nope', 3)).toThrow('Invalid color: nope');
});

test('a color as it is painted on its background', () => {
  const theme = { ...dark, background: '#102030' };
  expect(paintedHex('#0a0b0c', theme, readColor)).toBe('#0a0b0c');
  expect(paintedHex('rgba(16, 32, 48, 0.5)', theme, readColor)).toBe('#102030');
  expect(paintedHex('rgba(255, 255, 255, 0)', theme, readColor)).toBe('#102030');
});
