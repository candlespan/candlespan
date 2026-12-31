import { expect, test } from 'vitest';
import type { Frame } from '../../../src/module-types.ts';
import { bar } from '../../helpers/bars.ts';
import { DOWN, takenChart } from '../../helpers/point-chart.ts';

test('a click: press with the point where it went down', () => {
  const { chart, pointer, heard, input } = takenChart();
  pointer.press();
  expect([pointer.grabs(), pointer.takes(), heard]).toEqual([true, false, []]);
  expect(pointer.release({ x: 53, y: 124 })).toBe(true);
  expect(heard).toEqual(['press 50 122']);
  expect(input.points[0]).toMatchObject({
    x: 50,
    y: 122,
    index: -32,
    reach: 6,
    touch: false,
    shift: false,
    ctrl: false,
    alt: false,
  });
  expect(input.points[0]!.value).toBeCloseTo(178, 6);
  expect(pointer.grabs()).toBe(false);
  // The scale stands still from the press on.
  expect(chart.held).toEqual([true, false]);
});

test('a finger presses too, also after a rest', () => {
  const { pointer, heard, input } = takenChart();
  pointer.press(DOWN, true);
  expect(pointer.release()).toBe(true);
  expect([heard, input.points[0]!.reach, input.points[0]!.touch]).toEqual([['press 50 122'], 22, true]);
});

test('a drag: its point, the moves, the release', () => {
  const { chart, pointer, heard } = takenChart();
  pointer.press();
  expect(pointer.drag()).toBe(true);
  pointer.move({ x: 50, y: 132 });
  expect([pointer.drag(), pointer.takes()]).toEqual([true, false]);
  expect(pointer.release({ x: 50, y: 132 })).toBe(true);
  expect(heard).toEqual(['drag 50 122', 'to 50 132', 'release']);
  expect(chart.held.at(-1)).toBe(false);
});

for (const drag of ['none', 'null'] as const) {
  test(`${drag === 'none' ? 'no drag' : 'a drag that gives null'}: the chart gets it, and the scale is free`, () => {
    const { chart, pointer, heard } = takenChart({ drag });
    pointer.press();
    expect([pointer.drag(), chart.held]).toEqual([false, [true, false]]);
    pointer.move({ x: 90, y: 122 });
    expect([pointer.drag(), pointer.release({ x: 90, y: 122 })]).toEqual([false, false]);
    expect(heard).toEqual(drag === 'none' ? [] : ['drag 50 122']);
  });
}

test('only the plot of the main pane', () => {
  const { chart, inputs, pointer, heard } = takenChart();
  for (const point of [
    { x: 50, y: 330 },
    { x: 400, y: 122 },
    { x: -1, y: 122 },
    { x: 50, y: -1 },
    { x: 50, y: 300 },
  ]) {
    // Nobody else is asked there either.
    expect(pointer.press(point)).toBe(true);
    expect([pointer.grabs(), pointer.drag(), pointer.release(point), inputs.gesture!.cursorAt(point)]).toEqual([
      false,
      false,
      false,
      undefined,
    ]);
  }
  expect([heard, chart.held]).toEqual([[], []]);
});

test('the cursor: its own, else a crosshair', () => {
  expect(takenChart().inputs.gesture!.cursorAt(DOWN)).toBe('crosshair');
  const { inputs, taken } = takenChart({ cursor: 'copy' });
  expect(inputs.gesture!.cursorAt(DOWN)).toBe('copy');
  taken.end();
  expect(inputs.gesture).toBeNull();
});

test('over: every place, and out once', () => {
  const { inputs, heard } = takenChart();
  const gesture = inputs.gesture!;
  gesture.over({ x: 60, y: 330 });
  for (const point of [DOWN, { x: 60, y: 122 }, { x: 60, y: 330 }, { x: 60, y: 340 }, null]) {
    gesture.over(point);
  }
  expect(heard.splice(0)).toEqual(['move 50 122', 'move 60 122', 'out']);
  gesture.over(DOWN);
  gesture.over(null);
  expect(heard).toEqual(['move 50 122', 'out']);
});

test('older bars between down and up: press gets the frame that its bar was read from', () => {
  const frames: Frame[] = [];
  const { chart, pointer } = takenChart({}, { press: (_, frame) => void frames.push(frame) });
  const { frame } = chart;
  pointer.press();
  chart.showBars([bar(-1), bar(0)]);
  pointer.release();
  expect(frames[0]).toBe(frame);
});

test('the last move was outside of the pane: `edge`, also when the pointer went up inside', () => {
  const { pointer, heard } = takenChart();
  pointer.press();
  pointer.drag();
  pointer.move({ x: 50, y: -40 });
  pointer.release({ x: 50, y: 60 });
  pointer.press();
  pointer.drag();
  pointer.move({ x: 50, y: 60 });
  pointer.release({ x: 50, y: 320 });
  expect(heard).toEqual(['drag 50 122', 'to 50 -40', 'release edge', 'drag 50 122', 'to 50 60', 'release edge']);
});

test('a bar and a price have a place, and none outside of the pane', () => {
  const { chart, inputs, taken } = takenChart();
  const crossAt = (index: number, value: number) => {
    taken.cross({ index, value });
    return inputs.gesture!.crossOn(chart.frame);
  };
  expect(crossAt(0, 180)).toEqual({ x: 375, y: 120 });
  expect([crossAt(3, 180), crossAt(0, 301), crossAt(0, NaN)]).toEqual([null, null, null]);
});

test('cross: kept until null or the end, one repaint for each place', () => {
  const { chart, inputs, taken } = takenChart();
  const gesture = inputs.gesture!;
  const cross = () => gesture.crossOn(chart.frame);
  expect(cross()).toBeUndefined();
  taken.cross({ index: 0, value: 180 });
  taken.cross({ index: 0, value: 180 });
  expect([cross(), chart.repaints]).toEqual([{ x: 375, y: 120 }, 1]);
  taken.cross({ index: 0, value: 181 });
  taken.cross(null);
  expect([cross(), chart.repaints]).toEqual([undefined, 3]);
  taken.cross({ index: 0, value: 180 });
  taken.end();
  taken.cross({ index: 0, value: 180 });
  expect([cross(), chart.repaints]).toEqual([undefined, 4]);
});

test('cross, older bars: the same bar, and one right of the last bar stays as far from it', () => {
  for (const index of [0, 5]) {
    const { chart, inputs, taken } = takenChart();
    // The place says which bar it is.
    const barOn = () => inputs.gesture!.crossOn({ ...chart.frame, x: (i) => i })?.x;
    taken.cross({ index, value: 180 });
    const older = Array.from({ length: 41 }, (_, i) => bar(i - 40));
    chart.showBars(older);
    for (let i = 0; i < 2; i++) {
      expect(barOn()).toBe(index + 40);
    }
    // And once more.
    chart.showBars([bar(-41), ...older]);
    expect(barOn()).toBe(index + 41);
    inputs.cancel('interval');
    expect(barOn()).toBeUndefined();
  }
});

test('cross: other bars than those it was said of have no place for it', () => {
  const { chart, inputs, taken } = takenChart();
  taken.cross({ index: 0, value: 180 });
  for (const time of [7, 0]) {
    chart.showBars([bar(time)]);
    expect(inputs.gesture!.crossOn(chart.frame)).toBeUndefined();
  }
});

test('without a picture cross holds nothing', () => {
  const { chart, inputs, taken } = takenChart();
  const { drawn, frame } = chart;
  chart.drawn = null;
  taken.cross({ index: 0, value: 180 });
  chart.drawn = drawn;
  expect(inputs.gesture!.crossOn(frame)).toBeUndefined();
});
