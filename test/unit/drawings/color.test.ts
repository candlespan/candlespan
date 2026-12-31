import { expect, test, vi } from 'vitest';
import { contrast, paintedColors } from '../../../src/controls/contrast.ts';
import { dark, light } from '../../../src/theme.ts';
import { clearColors } from '../../../src/drawings/chart/color.ts';
import { readColor } from '../../helpers/read-color.ts';

test('#8b5cf6 stays on both of our backgrounds', () => {
  const clear = clearColors(readColor);
  for (const theme of [dark, light]) {
    expect(clear('#8b5cf6', theme)).toBe('#8b5cf6');
  }
});

test('a color that is hard to see gets a contrast of 3', () => {
  const color = clearColors(readColor)('#1a1a1a', dark);
  expect(contrast(readColor(color), paintedColors(dark, readColor).background)).toBeGreaterThanOrEqual(3);
});

test('worked out once per theme and color', () => {
  const read = vi.fn(readColor);
  const clear = clearColors(read);
  const first = clear('#1a1a1a', dark);
  const calls = read.mock.calls.length;
  expect(clear('#1a1a1a', dark)).toBe(first);
  expect(read).toHaveBeenCalledTimes(calls);
  expect(clear('#1a1a1a', light)).toBe('#1a1a1a');
  expect(read.mock.calls.length).toBeGreaterThan(calls);
});
