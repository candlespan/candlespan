import { expect, test } from 'vitest';
import { AxisHold } from '../../../src/chart/axis-hold.ts';

test('one frame more for the legend holds nothing, a second one the widest axis', () => {
  const hold = new AxisHold();
  hold.atLeast('view');
  hold.drawn(72, true);
  expect(hold.atLeast('view')).toBe(0);
  hold.drawn(56, false);
  hold.drawn(72, true);
  expect(hold.atLeast('view')).toBe(0);
  hold.drawn(56, true);
  expect(hold.atLeast('view')).toBe(72);
  hold.drawn(80, true);
  expect(hold.atLeast('view')).toBe(80);
  hold.drawn(80, false);
  expect(hold.atLeast('view')).toBe(80);
});

test('it ends with the reason, also between the two frames', () => {
  const hold = new AxisHold();
  hold.atLeast('view', 1);
  hold.drawn(72, true);
  hold.atLeast('view', 2);
  hold.drawn(56, true);
  expect(hold.atLeast('view', 2)).toBe(0);
  hold.drawn(72, true);
  expect(hold.atLeast('view', 2)).toBe(72);
  expect(hold.atLeast('view', 3)).toBe(0);
});
