import { expect, test, vi } from 'vitest';
import { ZoomRest } from '../../../src/chart/zoom-rest.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

function setup() {
  const clock = new FakeClock();
  const view = { width: 8 };
  const rested = vi.fn<() => void>();
  const rest = new ZoomRest(clock, () => view.width, rested);
  const zoom = (width: number) => {
    view.width = width;
    rest.look();
  };
  return { clock, rest, rested, view, zoom };
}

test('three zooms 100 ms apart: told once, 300 ms after the last one', () => {
  const { clock, rest, rested, zoom } = setup();
  for (const width of [9, 10, 11]) {
    zoom(width);
    clock.advance(100);
  }
  clock.advance(199);
  expect([rested.mock.calls.length, rest.barWidth]).toEqual([0, 8]);
  clock.advance(1);
  expect([rested.mock.calls.length, rest.barWidth, clock.waiting]).toEqual([1, 11, 0]);
});

test('zoomed in and back within 300 ms: nobody is told, and no timer runs', () => {
  const { clock, rested, zoom } = setup();
  zoom(9);
  zoom(8);
  expect(clock.waiting).toBe(0);
  clock.advance(1000);
  expect(rested).not.toHaveBeenCalled();
});

test('a look without a change starts no timer, and does not begin anew', () => {
  const { clock, rest, rested, zoom } = setup();
  rest.look();
  expect(clock.waiting).toBe(0);
  zoom(9);
  clock.advance(200);
  rest.look();
  clock.advance(100);
  expect(rested).toHaveBeenCalledTimes(1);
});

test('settle: the newest one at once, the timer is gone, and nobody is told', () => {
  const { clock, rest, rested, zoom } = setup();
  zoom(9);
  clock.advance(100);
  rest.settle();
  expect([rest.barWidth, clock.waiting]).toEqual([9, 0]);
  clock.advance(1000);
  rest.look();
  expect([rested.mock.calls.length, clock.waiting]).toEqual([0, 0]);
});
