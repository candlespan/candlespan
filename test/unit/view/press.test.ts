import { expect, test } from 'vitest';
import type { InsideChart } from '../../../src/inside-rules.ts';
import { pressOf } from '../../../src/view/press.ts';
import { generateBars } from '../../helpers/bars.ts';

const DAY = 86_400_000;
/** Monday, December 14, 2026 and the seven days after it, 10 pixels each, over a pane of 300 pixels that ends at 97 and one below. */
const bars = generateBars(8, { start: Date.UTC(2026, 11, 14), step: DAY });
const frame = { bars, index: (x: number) => Math.floor(x / 10), value: (y: number) => 100 - y / 100 };
const drawn = {
  layout: {
    panes: [
      { top: 0, height: 300 },
      { top: 300, height: 100 },
    ],
  },
  frames: [frame, frame],
};
const chart = (tickSize = 0.25, shown: unknown = drawn) =>
  ({ picture: { drawn: shown }, loader: { symbol: { timezone: 'Etc/UTC', tickSize } } }) as unknown as InsideChart;
const event = { clientX: 400, clientY: 90, pointerType: 'mouse' };
const at = (x: number, y: number, given = chart()) => pressOf(given, '1D', { x, y }, event);

test('the bar, its time, and the price on a tick', () => {
  expect(at(35, 40)).toEqual({
    time: Date.UTC(2026, 11, 17),
    approximate: false,
    price: 99.5,
    bar: bars[3],
    pane: 0,
    clientX: 400,
    clientY: 90,
    touch: false,
  });
  expect(at(35, 40, chart(0.1))!.price).toBe(99.6);
  expect(Object.isFrozen(at(35, 40))).toBe(true);
});

test('right of the newest bar the time is a guess, and before the first one there is none', () => {
  expect(at(95, 40)).toMatchObject({ time: Date.UTC(2026, 11, 23), approximate: true, bar: null, price: 99.5 });
  expect(at(-15, 40)).toMatchObject({ time: null, approximate: false, bar: null, price: 99.5 });
});

test('a value of a pane below is no price', () => {
  expect(at(35, 300)).toMatchObject({ pane: 1, price: null, bar: bars[3] });
});

test('no picture, no press', () => {
  expect(at(35, 40, chart(1, null))).toBeNull();
  expect(at(35, 40, chart(1, { ...drawn, frames: [] }))).toBeNull();
});
