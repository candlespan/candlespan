import { expect, test, vi } from 'vitest';
import type { Frame, Hit, Painter, PointerAt } from '../../../src/module-types.ts';
import { frameIn, hitIn, painterIn } from '../../../src/other-symbols/own-prices.ts';

/** 200 pixels for the prices from 0 to 200. */
const legendHeight = vi.fn(() => 30);
const frame = Object.freeze({
  from: 3,
  get legendHeight() {
    return legendHeight();
  },
  y: (value: number) => 200 - value,
  value: (y: number) => 200 - y,
}) as unknown as Frame;

test('a frame in prices of which two make one of the axis', () => {
  const own = frameIn(frame, 2);
  expect([own.y(50), own.value(100), own.from]).toEqual([100, 50, 3]);
  expect([frame.y(50), Object.isFrozen(own), Object.keys(own)]).toEqual([150, true, Object.keys(frame)]);
  expect(legendHeight).not.toHaveBeenCalled();
  expect(own.legendHeight).toBe(30);
});

test('the prices of the axis need no other frame and no other painter', () => {
  const painter = {} as Painter;
  expect([frameIn(frame, 1) === frame, painterIn(painter, 1) === painter]).toEqual([true, true]);
});

test('a label stands at its price, and everything else is drawn as it is', () => {
  const painter = { axisLabel: vi.fn(), rect: vi.fn() } as unknown as Painter;
  const own = painterIn(painter, 2);
  own.axisLabel(50, 'x', '#fff');
  own.rect(1, 2, 3, 4, '#fff');
  expect(painter.axisLabel).toHaveBeenCalledWith(100, 'x', '#fff');
  expect(painter.rect).toHaveBeenCalledWith(1, 2, 3, 4, '#fff');
});

/** One of a module, as a class, whose private fields only its own `this` can read. */
class Dragged implements Hit {
  readonly distance = 3;
  readonly heard: string[] = [];
  #title = 'one';

  get title() {
    return this.#title;
  }

  press(at: PointerAt) {
    this.#title = 'pressed';
    this.heard.push(`press ${at.value}`);
  }

  items(at: PointerAt) {
    this.heard.push(`items ${at.value}`);
    return [{ key: 'one', label: this.#title, run() {} }];
  }

  drag(at: PointerAt) {
    const { heard } = this;
    heard.push(`drag ${at.value}`);
    return {
      move: (at: PointerAt) => void heard.push(`move ${at.value}`),
      release: (at: PointerAt) => void heard.push(`release ${at.value}`),
      cancel: (reason: string) => void heard.push(`cancel ${reason}`),
    };
  }
}
const half = (at: PointerAt) => ({ ...at, value: at.value / 2 });
const pointer = (value: number) => ({ value, edge: false }) as PointerAt & { edge: boolean };

test('whatever a hit hears of a pointer is in its prices', () => {
  const given = new Dragged();
  const own = hitIn(given, half);
  expect([own.distance, own.title, own.menu, own.cursor]).toEqual([3, 'one', undefined, undefined]);
  own.press!(pointer(100));
  expect(own.title).toBe('pressed');
  const items = own.items as Dragged['items'];
  expect(items(pointer(90)).map(({ label }) => label)).toEqual(['pressed']);
  const hold = own.drag!(pointer(80));
  hold.move(pointer(60));
  hold.release(pointer(40));
  hold.cancel('escape');
  expect(given.heard).toEqual(['press 50', 'items 45', 'drag 40', 'move 30', 'release 20', 'cancel escape']);
});

test('a frozen one, and one that returns nothing it should', async () => {
  const promise = Promise.reject(new Error('late'));
  const own = hitIn(
    Object.freeze({ distance: 0, drag: () => promise, press: () => undefined }) as unknown as Hit,
    half,
  );
  expect(own.press!(pointer(1))).toBeUndefined();
  const hold = own.drag!(pointer(1));
  expect(hold.move).toBeUndefined();
  await expect(Promise.resolve(hold)).rejects.toThrow('late');
});
