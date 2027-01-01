import { expect, test } from 'vitest';
import { lateColors } from '../../../src/controls/late-color.ts';
import { contrast } from '../../../src/controls/contrast.ts';
import { dark, greenRed, light } from '../../../src/theme.ts';
import { readColor } from '../../helpers/read-color.ts';

const PLOTS = ['#3b82f6', '#e0a030', '#2fb5a5', '#c678dd', '#e5534b', '#8a8f9c'];

test('a late color is paler, and can still be read', () => {
  for (const [theme, more] of [
    [dark, greenRed.dark],
    [light, greenRed.light],
  ] as const) {
    const [colors, background] = [lateColors(theme, readColor), readColor(theme.background)];
    const contrastOf = (css: string) => contrast(readColor(css), background);
    for (const color of [...PLOTS, theme.up, theme.down, more.up, more.down]) {
      const late = colors.late(color);
      expect(late).not.toBe(color);
      expect(contrastOf(late)).toBeGreaterThanOrEqual(4.5);
      expect(contrastOf(late)).toBeLessThan(Math.max(6, contrastOf(color)));
    }
    for (const each of [colors.quiet, colors.error]) {
      expect(contrastOf(each)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('a color that cannot be painted stays, and nothing throws', () => {
  expect(lateColors(dark, readColor).late('nope')).toBe('nope');
});

test('an error is the one of the controls, or without them the one of a fall', () => {
  expect(lateColors(dark, readColor).error).toBe(dark.controls!.destructive);
  expect(lateColors({ ...dark, controls: undefined }, readColor).error).toBe(dark.down);
});
