import { afterEach, expect, test, vi } from 'vitest';
import { createFrameScheduler, type Drawable } from '../../../src/render/frame-scheduler.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A window, what draws in it, and a function that runs its next frame. */
function fakeWindow() {
  const frames: (() => void)[] = [];
  const view: Drawable['view'] = {
    document: {} as Document,
    requestAnimationFrame: (callback) => frames.push(() => callback(0)),
  };
  return { view, frames, item: () => ({ view, draw: vi.fn() }), next: () => frames.at(-1)!() };
}

const setup = () => ({ scheduler: createFrameScheduler(), ...fakeWindow() });

test('many requests before a frame are one draw, and a frame draws only what asked since the last one', () => {
  const { scheduler, frames, item, next } = setup();
  const [a, b] = [item(), item()];
  for (const item of [a, b, a]) {
    scheduler.request(item);
  }
  next();
  scheduler.request(b);
  next();
  expect(frames).toHaveLength(2);
  expect([a, b].map(({ draw }) => draw.mock.calls.length)).toEqual([1, 2]);
});

test('a chart that cancels is not drawn, the others are, and later requests work', () => {
  const { scheduler, item, next } = setup();
  const [a, b] = [item(), item()];
  scheduler.cancel(a);
  for (const item of [a, b]) {
    scheduler.request(item);
  }
  scheduler.cancel(a);
  next();
  scheduler.request(a);
  scheduler.cancel(a);
  next();
  expect([a, b].map(({ draw }) => draw.mock.calls.length)).toEqual([0, 1]);
  scheduler.request(a);
  next();
  expect(a.draw).toHaveBeenCalledTimes(1);
});

test('a frame that all charts have cancelled leaves the one alone that was asked for after it', () => {
  const { scheduler, frames, item } = setup();
  const a = item();
  scheduler.request(a);
  scheduler.cancel(a);
  scheduler.request(a);
  frames[0]!();
  scheduler.request(a);
  expect(frames).toHaveLength(2);
  expect(a.draw).not.toHaveBeenCalled();
  frames[1]!();
  expect(a.draw).toHaveBeenCalledTimes(1);
});

test('a window that loads another page loses the frame it was asked for, and what stands there next gets its own', () => {
  const { scheduler, frames, view, item, next } = setup();
  const [old, fresh] = [item(), item()];
  scheduler.request(old);
  Object.assign(view, { document: {} });
  scheduler.request(fresh);
  expect(frames).toHaveLength(2);
  next();
  expect([old, fresh].map(({ draw }) => draw.mock.calls.length)).toEqual([0, 1]);
});

test('a chart that throws does not stop the others in the same frame', () => {
  const { scheduler, view, frames, item, next } = setup();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = new Error('broken');
  const others = [item(), item()];
  scheduler.request(others[0]!);
  scheduler.request({
    view,
    draw() {
      throw broken;
    },
  });
  scheduler.request(others[1]!);
  expect(frames).toHaveLength(1);
  next();
  for (const { draw } of others) {
    expect(draw).toHaveBeenCalledTimes(1);
  }
  expect(log).toHaveBeenCalledWith(broken);
});

test('a window without frames holds up only what stands in it, and nothing that has moved out of it', () => {
  const [hidden, seen] = [fakeWindow(), fakeWindow()];
  const scheduler = createFrameScheduler();
  const [stays, moves, other] = [hidden.item(), hidden.item(), seen.item()];
  const drawn = () => [stays, moves, other].map(({ draw }) => draw.mock.calls.length);
  for (const item of [stays, moves, other]) {
    scheduler.request(item);
  }
  moves.view = seen.view;
  scheduler.request(moves);
  seen.next();
  expect(drawn()).toEqual([0, 1, 1]);
  hidden.next();
  expect(drawn()).toEqual([1, 1, 1]);

  // The last one that leaves takes the frame with it, so that the next one in this window asks for its own.
  scheduler.request(stays);
  stays.view = seen.view;
  scheduler.request(stays);
  other.view = hidden.view;
  scheduler.request(other);
  expect([hidden.frames.length, seen.frames.length]).toEqual([3, 2]);
  hidden.next();
  expect(drawn()).toEqual([1, 1, 2]);
});
