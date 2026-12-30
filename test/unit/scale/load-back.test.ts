import { expect, test } from 'vitest';
import { LoadBack } from '../../../src/scale/load-back.ts';

/** What each frame gives, for the time of its oldest bar. */
const frames = (load: LoadBack, key: unknown, ...oldest: (number | undefined)[]) =>
  oldest.map((time) => load.follow(key, time));

test('every older page costs one, and a frame without one nothing', () => {
  expect(frames(new LoadBack(), 'a', 100, 100, 90, 90, 90, 80, 70)).toEqual([0, 0, 1, 1, 1, 2, 3]);
  expect(frames(new LoadBack(), 'a', -100, -200)).toEqual([0, 1]);
});

test('another wish counts anew, also one that was away for a frame', () => {
  const load = new LoadBack();
  frames(load, 'a', 100, 90, 80);
  expect(frames(load, 'b', 70, 60)).toEqual([0, 1]);
  load.follow(undefined, 60);
  expect(frames(load, 'b', 60, 50)).toEqual([0, 1]);
});

test('a reload counts anew, and so does the first page after no bars', () => {
  const load = new LoadBack();
  expect(frames(load, 'a', 100, 90, 95, 85)).toEqual([0, 1, 0, 1]);
  load.follow('a', undefined);
  expect(frames(load, 'a', 200, 100)).toEqual([0, 1]);
  expect(frames(new LoadBack(), 'a', undefined, 100, 90).slice(1)).toEqual([0, 1]);
});
