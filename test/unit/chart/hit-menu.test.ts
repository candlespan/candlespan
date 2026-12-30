// Who is asked for the menu: the right button, and a finger that has rested.
import { expect, test } from 'vitest';
import type { Hit, Layer } from '../../../src/module-types.ts';
import { chartOf, DOWN, lineOf } from '../../helpers/gesture-chart.ts';
import { grabLine } from '../../helpers/grab-line.ts';

/** Nothing is there but a menu. `act` says whether it takes the gesture. */
const freePlace = (calls: string[], name: string, act: () => boolean): Layer => ({
  draw() {},
  hit: ({ reach }) => ({
    distance: reach,
    menu({ x, y, value, touch }) {
      calls.push(`${name} ${x} ${y} ${value}${touch ? ' touch' : ''}`);
      return act();
    },
  }),
});

/** A finger that has rested, and moved less than a drag. */
const rests = ({ gesture }: ReturnType<typeof chartOf>) => {
  gesture.press(DOWN, true);
  return gesture.release({ x: 50, y: 124 }, true);
};

test('the right button: menu at its point, and whether it was taken', () => {
  for (const menu of [true, false]) {
    const { gesture, calls, chart } = lineOf({ menu });
    expect(gesture.menu(DOWN)).toBe(menu);
    expect(calls).toEqual(['menu 178.00']);
    // Beside the line, as far as a mouse reaches.
    expect(gesture.menu({ x: 50, y: 127 })).toBe(false);
    expect([calls.length, chart.held]).toEqual([1, []]);
  }
  expect(lineOf().gesture.menu(DOWN)).toBe(false);
});

test('no menu without a picture', () => {
  const { gesture, calls, chart } = lineOf({ menu: true });
  chart.drawn = null;
  expect([gesture.menu(DOWN), gesture.hasMenu(DOWN)]).toEqual([false, false]);
  expect(calls).toEqual([]);
});

test('the next hit is asked when the first has not taken it', () => {
  const right = ({ gesture }: ReturnType<typeof chartOf>) => gesture.menu(DOWN);
  for (const [ask, at] of [
    [right, '50 122 178'],
    [rests, '50 122 178 touch'],
  ] as const) {
    for (const taken of [false, true]) {
      const calls: string[] = [];
      const all = chartOf(
        freePlace(calls, 'below', () => true),
        freePlace(calls, 'above', () => taken),
      );
      expect(ask(all)).toBe(true);
      expect(calls).toEqual(taken ? [`above ${at}`] : [`above ${at}`, `below ${at}`]);
    }
  }
});

test('a finger that has rested: menu, and press only if nobody has taken it', () => {
  for (const menu of [true, false]) {
    const all = lineOf({ menu });
    expect(rests(all)).toBe(true);
    expect(all.calls).toEqual(menu ? ['menu 178.00'] : ['menu 178.00', 'press 178.00']);
    expect([all.chart.held.length, all.chart.watches, all.gesture.grabs()]).toEqual([2, 0, false]);
  }
});

test('a release without a rest is a press', () => {
  const { gesture, calls } = lineOf({ menu: true });
  gesture.press(DOWN, false);
  expect(gesture.release(DOWN)).toBe(true);
  expect(calls).toEqual(['press 178.00']);
});

test('rested, then moved: a drag without a menu', () => {
  const { gesture, calls } = lineOf({ menu: true });
  gesture.press(DOWN, true);
  gesture.drag();
  gesture.move({ x: 50, y: 112 });
  expect(gesture.release({ x: 50, y: 110 }, true)).toBe(true);
  expect(calls).toEqual(['drag 178.00', 'move 188.00', 'release 188.00']);
});

test('a menu that cancels the gesture: nobody else is asked, nothing is pressed', () => {
  for (const reason of ['symbol', 'destroyed'] as const) {
    const calls: string[] = [];
    const line = grabLine(180);
    const cancels = () => (all.gesture.cancel(reason), false);
    const all = chartOf(
      freePlace(calls, 'other', () => true),
      {
        draw() {},
        hit: (at, frame) => ({ ...(line.layer.hit!(at, frame) as Hit), distance: 0, menu: cancels }),
      },
    );
    expect(rests(all)).toBe(true);
    expect([calls, line.seen.calls]).toEqual([[], []]);
    // It has not taken it, so the browser shows its menu.
    expect(all.gesture.menu(DOWN)).toBe(false);
    expect(calls).toEqual([]);
  }
});

test('a hit with only a menu: the drag and a tap are for the chart', () => {
  const calls: string[] = [];
  const all = chartOf(freePlace(calls, 'free', () => false));
  const { gesture, chart } = all;
  gesture.press(DOWN, true);
  expect([gesture.grabs(), gesture.drag(), gesture.takes(), gesture.release(DOWN)]).toEqual([
    false,
    false,
    false,
    false,
  ]);
  gesture.press(DOWN, true);
  expect([gesture.release(DOWN), gesture.cursorAt(DOWN)]).toEqual([false, undefined]);
  expect([calls, chart.held, chart.watched]).toEqual([[], [], 0]);
  expect(rests(all)).toBe(false);
  expect(calls).toHaveLength(1);
});

test('for the menu that a browser sends for a finger: whether somebody has one, and nobody is asked', () => {
  const { gesture, calls } = lineOf({ menu: false });
  expect([DOWN, { x: 50, y: 140 }, { x: 50, y: 143 }].map((point) => gesture.hasMenu(point))).toEqual([
    true,
    true,
    false,
  ]);
  expect(calls).toEqual([]);
  expect(lineOf().gesture.hasMenu(DOWN)).toBe(false);
});

/** Menus of a module. `opens` says for which they open: 'above', 'place', or the title of a hit. */
function withMenus(all: ReturnType<typeof chartOf>, ...opens: string[]) {
  const asked: string[] = [];
  all.chart.menus = {
    open(at, isAbove) {
      const what = 'hit' in at ? at.hit.title! : isAbove ? 'above' : 'place';
      asked.push(what);
      return opens.includes(what);
    },
  };
  return asked;
}

const thing = (title: string, more: Partial<Hit> = {}): Layer => ({
  draw() {},
  hit: () => ({ distance: 1, title, items: () => [], ...more }),
});

test('menus of a module: first what lies above, then hit by hit, last the place', () => {
  const FREE = { x: 50, y: 200 };
  const right = ({ gesture }: ReturnType<typeof chartOf>, point = DOWN) => gesture.menu(point);
  const finger = ({ gesture }: ReturnType<typeof chartOf>, point = DOWN) => (
    gesture.press(point, true),
    gesture.release(point, true)
  );
  for (const ask of [right, finger]) {
    const all = () => chartOf(thing('back'), thing('front'));
    const [none, above, one] = [all(), all(), all()];
    expect([withMenus(none), ask(none)]).toEqual([['above', 'front', 'back', 'place'], false]);
    expect([withMenus(above, 'above', 'front'), ask(above)]).toEqual([['above'], true]);
    expect([withMenus(one, 'back', 'place'), ask(one)]).toEqual([['above', 'front', 'back'], true]);
    const empty = chartOf();
    expect([withMenus(empty, 'place'), ask(empty, FREE)]).toEqual([['above', 'place'], true]);
  }
});

test('menu of a hit itself comes before its items', () => {
  const all = chartOf(thing('own', { menu: () => true }), thing('other', { distance: 3 }));
  const asked = withMenus(all, 'own', 'place');
  expect([all.gesture.menu(DOWN), asked]).toEqual([true, ['above']]);
});

test('a hit with only items is not there for a press, and without menus nobody has one', () => {
  const all = chartOf(thing('line'));
  all.gesture.press(DOWN, true);
  expect(all.gesture.release(DOWN)).toBe(false);
  expect([all.gesture.menu(DOWN), all.gesture.hasMenu(DOWN), all.gesture.cursorAt(DOWN)]).toEqual([
    false,
    false,
    undefined,
  ]);
  withMenus(all);
  expect(all.gesture.hasMenu({ x: 50, y: 200 })).toBe(true);
});

test('a tap and a drag of a finger open no menu', () => {
  const all = chartOf();
  const asked = withMenus(all, 'place');
  all.gesture.press(DOWN, true);
  expect(all.gesture.release(DOWN)).toBe(false);
  expect(asked).toEqual([]);
});
