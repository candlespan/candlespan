import { expect, test, vi } from 'vitest';
import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import { paneFrames } from '../../../src/chart/pane-frame.ts';
import { PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { PRICES } from '../../../src/scale/scale-in-use.ts';
import { bar } from '../../helpers/bars.ts';
import { themeOf } from '../../helpers/fake-module.ts';

/** A plot of 400 by 300, and a pane of 100 below it. */
function layout(range: PriceRange | null = { min: 0, max: 100 }): FrameLayout {
  const main = { top: 0, height: 300, axis: new PriceAxis({ min: 0, max: 300 }, 300), ticks: [], format: String };
  return {
    view: { barWidth: 10, rightOffset: 2 },
    width: 400,
    height: 400,
    visible: { from: 1, to: 2 },
    timeTicks: [],
    auto: null,
    scale: PRICES,
    panes: [main, { ...main, top: 300, height: 100, axis: range && new PriceAxis(range, 100) }],
  };
}
const shared = { bars: [bar(0), bar(1), bar(2)], theme: themeOf('#000000'), bodyWidth: 7, wickWidth: 1 };
const look = { ...shared, legendHeight: (pane: number) => [40, 0][pane]! };

test('one frozen frame per pane, with its own height and scale', () => {
  const frames = paneFrames(layout(), look);
  expect(frames).toHaveLength(2);
  for (const frame of frames) {
    expect(frame).toMatchObject({ ...shared, from: 1, to: 2, width: 400, barWidth: 10 });
    expect(frame.x(2)).toBe(375); // two bars and a half before the right edge
    expect(Object.isFrozen(frame)).toBe(true);
  }
  expect(frames.map(({ height }) => height)).toEqual([300, 100]);
  expect([frames[0]!.y(180), frames[1]!.y(70)]).toEqual([120, 30]);
});

test('wickWidth is on the frame', () => {
  expect(paneFrames(layout(), look).map(({ wickWidth }) => wickWidth)).toEqual([1, 1]);
});

test('value is the opposite of y', () => {
  const frames = paneFrames(layout(), look);
  expect([frames[0]!.value(120), frames[1]!.value(30)]).toEqual([180, 70]);
});

test('index is the opposite of x', () => {
  const [frame] = paneFrames(layout(), look);
  expect([375, 395, 5, frame!.x(1)].map((x) => frame!.index(x))).toEqual([2, 4, -35, 1]);
  expect(Object.is(frame!.index(354), 0)).toBe(true);
});

test('every pane knows what its legend covers', () => {
  const legendHeight = vi.fn(look.legendHeight);
  const frames = paneFrames(layout(), { ...look, legendHeight });
  // Measuring the legend costs time, so nobody does it for a module that does not ask.
  expect(legendHeight).not.toHaveBeenCalled();
  expect(frames.map((frame) => frame.legendHeight)).toEqual([40, 0]);
});

test('all frames have the same getter, because V8 would keep the chart of the last one in memory', () => {
  const getters = [layout(), layout()]
    .flatMap((each) => paneFrames(each, look))
    .map((frame) => Object.getOwnPropertyDescriptor(frame, 'legendHeight')!.get);
  expect(getters).toHaveLength(4);
  expect(new Set(getters).size).toBe(1);
  // A copy has the number.
  expect({ ...paneFrames(layout(), look)[0]! }.legendHeight).toBe(40);
});

test('a pane without a range has no place for a value', () => {
  const frame = paneFrames(layout(null), look)[1]!;
  expect([frame.y(5), frame.value(5)]).toEqual([NaN, NaN]);
});

test('without a visible bar there is no frame', () => {
  expect(paneFrames({ ...layout(), visible: null }, look)).toEqual([]);
});
