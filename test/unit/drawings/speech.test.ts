// What a screen reader hears of the keys.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { horizontalLine, regressionChannel, trendLine, verticalLine } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const chartWith = () => new DrawingChart({ available: [trendLine, horizontalLine] });
/** What is there after so many ms. A space without a break marks a text that is said again. */
const heard = (chart: DrawingChart, ms: number) => {
  vi.advanceTimersByTime(ms);
  return chart.note('drawings-spoken');
};

test('a line with the keyboard alone', () => {
  const chart = chartWith();
  chart.key('†', { altKey: true, code: 'KeyT' });
  expect([heard(chart, 499), heard(chart, 1)]).toEqual(['', 'Trend line, Dec 25, 2026, 03:00, $50']);
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Point 1 of 2: Dec 25, 2026, 03:00, $50');
  chart.key('ArrowUp');
  chart.key('ArrowRight');
  expect(heard(chart, 499)).toBe('Point 1 of 2: Dec 25, 2026, 03:00, $50');
  // Nobody knows yet whether the market is open by then.
  expect(heard(chart, 1)).toBe('≈ Dec 25, 2026, 04:00, $50.07');
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Trend line added, $50 to $50.07');
  chart.key('ArrowUp');
  expect(heard(chart, 500)).toBe('Trend line, $50.07 to $50.14');
  chart.key('Delete');
  expect(heard(chart, 100)).toBe('Trend line removed');
});

test('on the clock of the chart, and one point has one price', () => {
  const chart = chartWith();
  chart.state.set({ ...chart.state.current, timezone: 'Asia/Tokyo' });
  chart.key('˙', { altKey: true, code: 'KeyH' });
  expect(heard(chart, 500)).toBe('Horizontal line, Dec 25, 2026, 12:00, $50');
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Horizontal line added, $50');
});

test('one without prices is said with its time, also after a move', () => {
  const chart = new DrawingChart({ available: [verticalLine] });
  chart.pick('vertical-line');
  chart.key('ArrowLeft');
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Vertical line added, Dec 25, 2026, 02:00');
  chart.key('ArrowLeft');
  expect(heard(chart, 500)).toBe('Vertical line, Dec 25, 2026, 01:00');
});

test('the second one of a kind is said too', () => {
  const chart = chartWith();
  const removed = [1, 2].map(() => {
    chart.api.select(chart.api.add({ tool: 'trend-line', points: LINE }));
    chart.key('Delete');
    return heard(chart, 100);
  });
  expect(removed).toEqual(['Trend line removed', 'Trend line removed\u00a0']);
});

test('the mouse says nothing', () => {
  const chart = chartWith();
  chart.pick('trend-line');
  chart.click(445, 190);
  chart.click(545, 138);
  chart.pull([495, 164], [505, 150]);
  expect(heard(chart, 1000)).toBe('');
});

test('a channel has two times and no price', () => {
  const chart = new DrawingChart({ available: [regressionChannel] });
  chart.pick('regression-channel');
  chart.key('ArrowLeft'); // brings the crosshair
  chart.key('Enter');
  chart.key('ArrowLeft');
  chart.key('Enter');
  expect(heard(chart, 100)).toBe('Regression channel added, Dec 25, 2026, 02:00 to Dec 25, 2026, 01:00');
});
