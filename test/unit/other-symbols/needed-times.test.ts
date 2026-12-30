import { expect, test } from 'vitest';
import { neededTimes } from '../../../src/other-symbols/needed-times.ts';
import { range } from '../../helpers/loader-setup.ts';

const bars = range(1000, 1099);
/** 40 bars in view. */
const layout = (from: number) => ({
  view: { barWidth: 8, rightOffset: 0 },
  width: 320,
  visible: { from, to: from + 39 },
});

test('the first visible bar, and half a screen before it', () => {
  expect(neededTimes(layout(50), bars, null)).toEqual({ view: 1050, ask: 1030 });
  expect(neededTimes(layout(10), bars, null)).toEqual({ view: 1010, ask: 1000 });
});

test('up to a base that is out of view', () => {
  expect(neededTimes(layout(50), bars, 1007)).toEqual({ view: 1007, ask: 1007 });
  expect(neededTimes(layout(50), bars, 1040)).toEqual({ view: 1040, ask: 1030 });
  expect(neededTimes(layout(50), bars, 1060)).toEqual({ view: 1050, ask: 1030 });
});

test('with the bars that a layer needs before the first visible one', () => {
  expect(neededTimes(layout(50), bars, null, 5)).toEqual({ view: 1045, ask: 1030 });
  expect(neededTimes(layout(50), bars, null, 35.5)).toEqual({ view: 1014, ask: 1014 });
  expect(neededTimes(layout(50), bars, null, Infinity)).toEqual({ view: 1000, ask: 1000 });
});

test('without a visible bar nothing is needed', () => {
  expect(neededTimes({ ...layout(50), visible: null }, bars, null)).toBe(null);
});
