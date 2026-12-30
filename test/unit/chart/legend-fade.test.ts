import { expect, test } from 'vitest';
import { opacityAt } from '../../../src/chart/legend-fade.ts';

const prices = { left: 8, right: 300, top: 6, bottom: 24 };
const rows = { left: 8, right: 120, top: 24, bottom: 42 };

test('texts fade only over candles, and more under the pointer than elsewhere', () => {
  const at = (x: number, y: number, covers = true) =>
    opacityAt([prices, rows], (box) => covers && box === rows, { x, y });
  expect(opacityAt([prices, rows], () => true, null)).toBe(1);
  expect(at(50, 30, false)).toBe(1);
  expect(at(400, 300)).toBe(0.6);
  expect([at(50, 30), at(250, 10), at(126, 30)]).toEqual([0.15, 0.15, 0.15]);
  // Next to the lower line, and below the upper one.
  expect(at(200, 40)).toBe(0.6);
});

test('with the keyboard nobody points at the text', () => {
  expect(opacityAt([prices], () => true, { x: 50, y: 10, byKey: true })).toBe(0.6);
});
