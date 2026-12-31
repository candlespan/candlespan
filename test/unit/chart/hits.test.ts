import { expect, test } from 'vitest';
import { hitsAt, pointIn, whoGets, type Found, type Point } from '../../../src/chart/hits.ts';
import type { Hit, HitList, Layer, PointerAt } from '../../../src/module-types.ts';
import { drawnPanes } from '../../helpers/drawn-panes.ts';

const near = (distance: number): Layer => ({ hit: () => ({ distance }), draw() {} });
const NONE: Layer = { draw() {} };

test('a point has the value at its place', () => {
  const [main, own] = [near(0), near(0)];
  const drawn = drawnPanes({ main: [main], own: [own] });
  const at = (layer: Layer, y: number, touch = false) => pointIn(drawn, layer, { x: 10, y }, touch);
  const rest = { reach: 6, touch: false, edge: false, index: -36, shift: false, ctrl: false, alt: false };
  expect(at(main, 120)).toEqual({ x: 10, y: 120, value: 180, ...rest });
  expect(at(own, 330)).toEqual({ x: 10, y: 30, value: 70, ...rest });
  expect(at(own, 330, true)).toMatchObject({ reach: 22, touch: true });
});

test('the bar at a place, kept in the plot', () => {
  const layer = near(0);
  const index = (x: number) => pointIn(drawnPanes({ main: [layer] }), layer, { x, y: 120 }, false)!.index;
  // At 405 there would be a bar 3, which nobody can see.
  expect([375, 385, 400, 450, 0, -30].map(index)).toEqual([0, 1, 2, 2, -37, -37]);
  expect(Object.is(index(374), 0)).toBe(true);
});

test('keys: missing ones are false', () => {
  const layer = near(0);
  const keys = { shift: true, ctrl: false, alt: false };
  const at = (point: Point) => pointIn(drawnPanes({ main: [layer] }), layer, point, false);
  expect(at({ x: 10, y: 120, keys })).toMatchObject(keys);
  expect(at({ x: 10, y: 120 })).toMatchObject({ ...keys, shift: false });
});

test('outside of the pane the value is the one at its edge', () => {
  const layer = near(0);
  const at = (y: number) => {
    const { y: own, value, edge } = pointIn(drawnPanes({ main: [layer] }), layer, { x: 10, y }, false)!;
    return { y: own, value, edge };
  };
  expect(at(-20)).toEqual({ y: -20, value: 300, edge: true });
  expect(at(350)).toEqual({ y: 350, value: 0, edge: true });
  // A mouse at the edge of the screen gets no farther than its last pixel.
  expect([0, 0.9, 1, 2, 298.9, 299, 299.5, 300].map((y) => at(y).edge)).toEqual([
    true,
    true,
    false,
    false,
    false,
    true,
    true,
    true,
  ]);
});

test('there is no point in a pane that has gone, that has no range, or without a picture', () => {
  const layer = near(0);
  const point = { x: 10, y: 330 };
  expect(pointIn(drawnPanes(), layer, point, false)).toBeNull();
  expect(pointIn(drawnPanes({ own: [layer], range: null }), layer, point, false)).toBeNull();
  expect(pointIn(null, layer, point, false)).toBeNull();
  const drawn = drawnPanes({ own: [layer] });
  expect(pointIn({ ...drawn, frames: [] }, layer, point, false)).toBeNull();
});

const hold = { move() {}, release() {}, cancel() {} };
const press = { press() {} };
const drag = { drag: () => hold };
const menu = { menu: () => true };
type Parts = Partial<Hit> & { distance: number };

/** One layer per list, drawn one after the other. The hits have their numbers, in this order. */
function gets(lists: ('below' | 'front' | Parts)[][], touch = false) {
  const numbers = new Map<Hit, number>();
  const main = lists.map((list): Layer => {
    const hits = list.filter((each) => typeof each === 'object');
    for (const hit of hits) {
      numbers.set(hit, numbers.size);
    }
    return { order: list.find((each) => typeof each === 'string'), draw() {}, hit: () => hits };
  });
  const { press, drag, menu, asks, list, cursor } = whoGets(hitsAt(drawnPanes({ main }), { x: 10, y: 120 }, touch));
  const number = (found: Found | null) => found && numbers.get(found.hit)!;
  return { press: number(press), drag: number(drag), menu: menu.map(number), asks, list: list.map(number), cursor };
}
const winner = (...lists: Parameters<typeof gets>[0]) => gets(lists).press;

test('the nearest wins, of equal ones the one that was drawn later', () => {
  const at = (distance: number) => ({ distance, ...press });
  expect(winner([at(4)], [at(2)])).toBe(1);
  expect(winner([at(2)], [at(4)])).toBe(0);
  expect(winner([at(3)], [at(3)])).toBe(1);
  expect(winner(['front', at(3)], [at(3)])).toBe(0);
  expect(winner([at(3)], ['below', at(3)])).toBe(0);
  // Within one layer it is the one that it names first.
  expect(winner([at(3), at(3)])).toBe(0);
});

test('the order is that of the picture: it is not read again', () => {
  const drawn = drawnPanes({ main: [near(3)] });
  Object.defineProperty(drawn.panes[0]!.layers[0], 'order', { get: () => expect.unreachable() });
  expect(hitsAt(drawn, { x: 10, y: 120 }, false)).toHaveLength(1);
});

test('a distance beyond the reach, below 0 or NaN is no hit, and hides none', () => {
  const counts = (distances: number[], touch = false) =>
    hitsAt(
      drawnPanes({ main: [{ draw() {}, hit: () => distances.map((distance) => ({ distance, ...drag })) }] }),
      { x: 10, y: 120 },
      touch,
    ).map(({ hit }) => hit.distance);
  expect(counts([0, 6, 6.1, -1, NaN])).toEqual([0, 6]);
  expect(counts([20, 22, 22.1], true)).toEqual([20, 22]);
});

test('a layer can give one hit, several or none', () => {
  const layers: Layer[] = [
    near(1),
    NONE,
    { draw() {}, hit: () => null },
    { draw() {}, hit: () => [] },
    { draw() {}, hit: () => [{ distance: 2 }, { distance: 3 }] },
  ];
  const found = hitsAt(drawnPanes({ main: layers }), { x: 10, y: 120 }, false);
  expect(found.map(({ hit }) => hit.distance)).toEqual([2, 3, 1]);
});

test('a press and a drag can go to two', () => {
  expect(gets([[{ distance: 1, ...press }], [{ distance: 3, ...drag }]])).toMatchObject({
    press: 0,
    drag: 1,
    cursor: 'ns-resize',
  });
});

const ASK: HitList = { open: () => null };
const guarded = { guarded: ASK, ...press, ...drag };

test('covers wins alone', () => {
  const others: Parts[] = [
    { distance: 0, selected: true, ...drag, ...menu },
    { distance: 0, ...guarded },
    { distance: 0, ...menu },
  ];
  expect(gets([others, [{ distance: 5, covers: true, ...drag, ...press }]])).toMatchObject({
    press: 3,
    drag: 3,
    menu: [3],
    list: [],
  });
  // Without a drag of its own the chart moves.
  expect(gets([others, [{ distance: 0, covers: true, ...press }]])).toMatchObject({
    press: 3,
    drag: null,
    cursor: 'pointer',
  });
  // Of two the front one.
  expect(winner([{ distance: 0, covers: true, ...press }], [{ distance: 1, covers: true, ...press }])).toBe(1);
});

test('the selected one gets the drag', () => {
  const lists = (selected: Partial<Hit>): Parts[][] => [
    [{ distance: 1, title: 'Stop', ...guarded }],
    [{ distance: 5, title: 'Line', selected: true, ...selected }],
  ];
  expect(gets(lists(drag))).toMatchObject({ press: null, drag: 1, list: [1, 0] });
  // Then the chart moves, and not what lies beside it.
  expect(gets(lists({}))).toMatchObject({ drag: null, list: [1, 0] });
  expect(gets([[{ distance: 1, ...drag }], [{ distance: 5, selected: true }]]).drag).toBeNull();
});

test('guarded beside another: nobody is picked', () => {
  const line = { distance: 1, title: 'Line', ...press, ...drag };
  const stop = { distance: 5, title: 'Stop', ...guarded };
  for (const other of [line, { ...line, guarded: ASK }]) {
    expect(gets([[stop], [other]])).toEqual({
      press: null,
      drag: null,
      menu: [],
      asks: ASK,
      list: [1, 0],
      cursor: 'pointer',
    });
  }
  expect(gets([[stop]])).toMatchObject({ press: 0, drag: 0, list: [] });
  // What has only a menu is no other thing.
  expect(gets([[stop], [{ distance: 0, title: 'Free', ...menu }]])).toMatchObject({
    press: 0,
    drag: 0,
    menu: [0, 1],
    list: [],
  });
});

test('the list: the front one first, each layer in its order, only with a title', () => {
  const a = [5, 1].map((distance) => ({ distance, title: 'a', ...guarded }));
  expect(gets([a, ['front', { distance: 3, title: 'b' }], [{ distance: 2 }]]).list).toEqual([2, 0, 1]);
});

test('several lists: that of the front one is asked, also without a title', () => {
  const [front, back]: HitList[] = [{ open: () => null }, { open: () => null }];
  const lists = [
    [{ distance: 1, title: 'a', guarded: back }],
    [{ distance: 2, title: 'b' }],
    [{ distance: 5, guarded: front }],
  ];
  expect(gets(lists).asks).toBe(front);
  expect(gets(lists.slice(0, 1)).asks).toBeUndefined();
});

test('nobody has a title: the press is for nobody', () => {
  const both = [
    { distance: 1, ...guarded, ...menu },
    { distance: 2, ...press },
  ];
  expect(gets([both])).toMatchObject({ press: null, drag: null, list: [], menu: [0, 1] });
});

test('the inside counts only alone', () => {
  const inside = { distance: 0, inside: true, ...press, ...drag };
  expect(gets([[inside], [{ distance: 5, ...press, ...drag }]])).toMatchObject({ press: 1, drag: 1, menu: [1] });
  expect(gets([[inside]])).toMatchObject({ press: 0, drag: null, cursor: 'pointer' });
  expect(gets([[{ ...inside, selected: true }]]).drag).toBeNull();
  expect(gets([[{ distance: 5, title: 'Stop', ...guarded }], [{ ...inside, title: 'Box' }]])).toMatchObject({
    press: 0,
    drag: 0,
    list: [],
  });
  // Of two the front one, although the other one is as near.
  expect(gets([[inside], [inside]])).toMatchObject({ press: 1, menu: [1] });
});

test('a finger: 12 px, beside something guarded 22', () => {
  const only = (distance: number) => ({ distance, title: 'Line', ...press });
  expect([12, 12.1].map((distance) => gets([[only(distance)]], true).press)).toEqual([0, null]);
  expect(gets([[{ distance: 22, ...drag }]], true).drag).toBe(0);
  expect(gets([[only(22)], [{ distance: 3, title: 'Stop', ...guarded }]], true)).toMatchObject({
    press: null,
    list: [1, 0],
  });
  expect(gets([[{ distance: 22, title: 'Stop', guarded: ASK, ...press }]], true).press).toBe(0);
  expect(gets([[{ distance: 22, ...menu }]], true).menu).toEqual([0]);
  // A free place that calls itself guarded is no thing that somebody could move.
  expect(gets([[only(22)], [{ distance: 3, guarded: ASK, ...menu }]], true).press).toBeNull();
  expect([6, 6.1].map((distance) => gets([[only(distance)]]).press)).toEqual([0, null]);
});

test('only items: for a finger within 12 px, as a free place beside it has its own menu', () => {
  const found = (distance: number, hit: Partial<Hit>) =>
    hitsAt(drawnPanes({ main: [{ draw() {}, hit: () => ({ distance, ...hit }) }] }), { x: 10, y: 120 }, true).length;
  expect([found(12, { items: 'row' }), found(13, { items: 'row' }), found(22, { menu: () => true })]).toEqual([
    1, 0, 1,
  ]);
});

test('menu: from the nearest on, what has nothing else last', () => {
  const [far, both, free] = [
    { distance: 4, ...press },
    { distance: 2, ...press, ...menu },
    (distance: number) => ({ distance, ...menu }),
  ];
  expect(gets([[far], [both], [free(0)]]).menu).toEqual([1, 0, 2]);
  expect(gets([[free(0)], [far], [both]]).menu).toEqual([2, 1, 0]);
  expect(gets([[free(6)], [free(6)], [free(1)]]).menu).toEqual([2, 1, 0]);
  expect(gets([[free(0)]])).toEqual({
    press: null,
    drag: null,
    menu: [0],
    asks: undefined,
    list: [],
    cursor: undefined,
  });
  expect(gets([[{ ...far, title: 'a', guarded: ASK }], [{ ...both, title: 'b' }], [free(0)]])).toMatchObject({
    menu: [],
    list: [1, 0],
  });
  // With anything else it is one like all others.
  for (const more of [press, { cursor: 'grab' }, drag]) {
    expect(gets([[{ distance: 2, ...press }], [{ distance: 1, ...menu, ...more }]]).menu).toEqual([1, 0]);
  }
});

test('nothing there: nobody gets anything', () => {
  expect(gets([[]])).toEqual({ press: null, drag: null, menu: [], asks: undefined, list: [], cursor: undefined });
});

test('only the layers of the pane under the point are asked, with the frame that was drawn', () => {
  const asked: unknown[] = [];
  const spy = (name: string): Layer => ({
    draw() {},
    hit(at, frame) {
      asked.push([name, at.y, at.value, frame]);
      return { distance: 1 };
    },
  });
  const [main, own] = [spy('main'), spy('own')];
  const drawn = drawnPanes({ main: [main], own: [own] });
  const found = [299, 300].map((y) => hitsAt(drawn, { x: 10, y }, false));
  expect(asked).toEqual([
    ['main', 299, 1, drawn.frames[0]],
    ['own', 0, 100, drawn.frames[1]],
  ]);
  expect(found).toMatchObject([
    [{ layer: main, at: { y: 299 }, axis: { range: { min: 0, max: 300 } } }],
    [{ layer: own, at: { y: 0 }, axis: { range: { min: 0, max: 100 } } }],
  ]);
});

test('one layer cannot change the point for the next one', () => {
  let seen: PointerAt | undefined;
  const bad: Layer = {
    draw() {},
    hit(at) {
      expect(() => Object.assign(at, { y: 1 })).toThrow(TypeError);
      return null;
    },
  };
  hitsAt(drawnPanes({ main: [{ draw() {}, hit: (at) => ((seen = at), null) }, bad] }), { x: 10, y: 120 }, false);
  expect(seen).toMatchObject({ y: 120 });
});

test('no hit on the axes, in a pane without a range and without a picture', () => {
  const both = { main: [near(0)], own: [near(0)] };
  const hit = (x: number, y: number, drawn = drawnPanes(both)) => hitsAt(drawn, { x, y }, false).length > 0;
  expect([hit(0, 0), hit(399, 399)]).toEqual([true, true]);
  // The price axis, the time axis, and what is beyond the chart.
  expect([hit(400, 120), hit(10, 400), hit(-1, 120), hit(10, -1)]).toEqual([false, false, false, false]);
  const without = drawnPanes({ ...both, range: null });
  expect([hit(10, 120, without), hit(10, 330, without)]).toEqual([true, false]);
  expect(hitsAt(null, { x: 10, y: 120 }, false)).toEqual([]);
  expect(hit(10, 120, { ...drawnPanes(both), frames: [] })).toBe(false);
  // A logarithm that has failed.
  const broken = drawnPanes(both).frames.map((frame) => ({ ...frame, value: () => NaN }));
  expect(hit(10, 120, { ...drawnPanes(both), frames: broken })).toBe(false);
});
