import { expect, test } from 'vitest';
import { createPressGuard } from '../../../src/controls/meant.ts';

const CANCEL = { title: 'Cancel' };
const EDIT = { title: 'Edit' };

/** A click of a finger, `detail` is 0 for a key. */
const press = (button: { title: string }, timeStamp: number, [clientX, clientY] = [100, 100], detail = 1) =>
  ({ currentTarget: button, timeStamp, clientX, clientY, detail }) as unknown as MouseEvent;

test('another button under the finger is not meant, for 300 ms and within 24 px', () => {
  const { meant } = createPressGuard();
  expect(meant(press(CANCEL, 1000))).toBe(true);
  expect(meant(press(EDIT, 1299, [100, 123]))).toBe(false);
  expect(meant(press(CANCEL, 1299))).toBe(true);
  expect(meant(press(EDIT, 1300, [100, 124]))).toBe(true);
  expect(meant(press(CANCEL, 1600))).toBe(true);
});

test('the button of the next line has the same title and is another one', () => {
  const { meant } = createPressGuard();
  expect(meant(press(CANCEL, 1000))).toBe(true);
  expect(meant(press({ title: 'Cancel' }, 1200))).toBe(false);
});

test('the same button that is about something else now is another one', () => {
  const { meant } = createPressGuard();
  const button = { title: 'Cancel 1' };
  expect(meant(press(button, 1000))).toBe(true);
  button.title = 'Cancel 2';
  expect(meant(press(button, 1200))).toBe(false);
});

test('something has come under the finger, or has the focus: for 500 ms neither a press nor a key is meant', () => {
  const { meant, opened } = createPressGuard();
  const before = performance.now();
  opened();
  const after = performance.now();
  expect(meant(press(CANCEL, before + 499, [300, 300]))).toBe(false);
  // The page was busy, and has opened it only after the second tap.
  expect(meant(press(CANCEL, before - 100))).toBe(false);
  expect(meant(press(EDIT, before + 499, [0, 0], 0))).toBe(false);
  expect(meant(press(EDIT, after + 500, [0, 0], 0))).toBe(true);
  expect(meant(press(CANCEL, after + 500, [300, 300]))).toBe(true);
});

test('a press counts from where it began, however long it is held', () => {
  const { meant } = createPressGuard();
  expect(meant(press(CANCEL, 1000), 900)).toBe(true);
  expect(meant(press(EDIT, 2000), 1299)).toBe(false);
  expect(meant(press(EDIT, 2000), 1300)).toBe(true);
  const other = createPressGuard();
  other.opened();
  const now = performance.now();
  expect(other.meant(press(CANCEL, now + 5000), now + 100)).toBe(false);
  expect(other.meant(press(CANCEL, now + 5000), now + 500)).toBe(true);
});
