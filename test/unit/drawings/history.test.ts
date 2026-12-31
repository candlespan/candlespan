import { expect, test } from 'vitest';
import { History, put } from '../../../src/drawings/chart/history.ts';
import type { StoredDrawing } from '../../../src/drawings/types.ts';

const drawing = (width: number): StoredDrawing => ({
  key: 'a',
  symbolId: 'ACME',
  tool: 'trend-line',
  points: [],
  inputs: { width },
});

test('the changes of one gesture are one step, and those of the next one another', () => {
  const history = new History();
  const [one, two] = [{}, {}];
  const change = (from: number, to: number, gesture?: object) =>
    history.add([{ key: 'a', at: 0, before: drawing(from), after: drawing(to) }], gesture);
  change(1, 2, one);
  change(2, 3, one);
  change(3, 4, two);
  change(4, 5);
  change(5, 6);
  const widths = [6];
  while (history.canUndo) {
    widths.push(history.go('undo', [drawing(widths.at(-1)!)])![0]!.after!.inputs.width as number);
  }
  expect(widths).toEqual([6, 5, 4, 3, 1]);
});

test('a step about several puts each back to its place, and leaves alone what somebody else has changed since', () => {
  const history = new History();
  const [a, b, c] = ['a', 'b', 'c'].map((key) => ({ ...drawing(1), key })) as [
    StoredDrawing,
    StoredDrawing,
    StoredDrawing,
  ];
  history.add([
    { key: 'a', at: 0, before: a, after: null },
    { key: 'c', at: 1, before: c, after: null },
  ]);
  const back = history.go('undo', [b])!;
  expect(put([b], back).map(({ key }) => key)).toEqual(['a', 'b', 'c']);
  expect(put([a, b, c], history.go('redo', [a, b, c])!)).toEqual([b]);
  // `a` is there again, with another width.
  const other = { ...a, inputs: { width: 9 } };
  expect(put([other, b], history.go('undo', [other, b])!)).toEqual([other, c, b]);
});

test('a gesture goes on in a new step after a change of somebody else in the middle of it, which stays then', () => {
  const history = new History();
  const gesture = {};
  history.add([{ key: 'a', at: 0, before: drawing(1), after: drawing(2) }], gesture);
  history.add([{ key: 'a', at: 0, before: drawing(7), after: drawing(3) }], gesture);
  expect(history.go('undo', [drawing(3)])).toEqual([{ key: 'a', at: 0, after: drawing(7) }]);
  expect(history.go('undo', [drawing(7)])).toBeNull();
});

test('a gesture that is back where it began is no step, and what comes after it is not added to the step before', () => {
  const history = new History();
  const gesture = {};
  const change = (from: number, to: number, gesture?: object) =>
    history.add([{ key: 'a', at: 0, before: drawing(from), after: drawing(to) }], gesture);
  change(1, 2, gesture);
  change(2, 1, gesture);
  expect(history.canUndo).toBe(false);
  change(1, 2);
  change(2, 3, gesture);
  change(3, 2, gesture);
  change(2, 5, gesture);
  expect(history.go('undo', [drawing(5)])).toEqual([{ key: 'a', at: 0, after: drawing(2) }]);
  expect(history.go('undo', [drawing(2)])).toEqual([{ key: 'a', at: 0, after: drawing(1) }]);
});

test('a gesture that is back where it began leaves the way forward', () => {
  const history = new History();
  const change = (from: number, to: number, gesture?: object) =>
    history.add([{ key: 'a', at: 0, before: drawing(from), after: drawing(to) }], gesture);
  change(1, 2);
  history.go('undo', [drawing(2)]);
  const gesture = {};
  change(1, 3, gesture);
  expect(history.canRedo).toBe(false);
  change(3, 4, gesture);
  change(4, 1, gesture);
  expect([history.canUndo, history.canRedo]).toEqual([false, true]);
  expect(history.go('redo', [drawing(1)])).toMatchObject([{ key: 'a', after: drawing(2) }]);
  history.go('undo', [drawing(2)]);
  change(1, 5, {});
  expect(history.canRedo).toBe(false);
});
