import { describe, expect, test } from 'vitest';
import type { HitEnd, HitGesture } from '../../../src/chart/hit-gesture.ts';
import type { Hit, HitList, Layer, Painter } from '../../../src/module-types.ts';
import { drawnPanes } from '../../helpers/drawn-panes.ts';
import { chartOf, DOWN, lineOf } from '../../helpers/gesture-chart.ts';
import { grabLine } from '../../helpers/grab-line.ts';

// Everything in here is also done to a layer without the guard of the host: the gesture alone has to end a hold once.

const ENDS: HitEnd[] = ['pointer', 'escape', 'hidden', 'symbol', 'interval', 'input', 'picture', 'module', 'destroyed'];

/** With a hit of its own, at any point. */
const hitOf = (hit: Partial<Hit>) => chartOf({ draw() {}, hit: () => ({ distance: 0, ...hit }) });

/** What a hold hears, in order. */
function holdOf(calls: string[]) {
  return {
    move: () => void calls.push('move'),
    release: () => void calls.push('release'),
    cancel: (reason: string) => void calls.push(`cancel ${reason}`),
  };
}

const flags = (gesture: HitGesture) => ({ grabs: gesture.grabs(), takes: gesture.takes(), holds: gesture.holds });

test('a tap: press with the point where it went down', () => {
  const { gesture, calls, line } = lineOf();
  gesture.press(DOWN, false);
  expect(gesture.release({ x: 50, y: 124 })).toBe(true);
  expect(calls).toEqual(['press 178.00']);
  expect(line.seen.value).toBe(180);
  expect(gesture.release(DOWN)).toBe(false);
});

test('a drag: the press point first, then the moves, then the release', () => {
  const { gesture, calls, line } = lineOf();
  gesture.press(DOWN, false);
  expect(flags(gesture)).toEqual({ grabs: true, takes: false, holds: false });
  expect(gesture.drag()).toBe(true);
  expect(flags(gesture)).toEqual({ grabs: true, takes: true, holds: true });
  gesture.move({ x: 50, y: 112 });
  expect(gesture.release({ x: 50, y: 110 })).toBe(true);
  expect(calls).toEqual(['drag 178.00', 'move 188.00', 'release 188.00']);
  // Grabbed 2 px off, it has moved as far as the pointer.
  expect(line.seen.value).toBe(190);
  expect(flags(gesture)).toEqual({ grabs: false, takes: false, holds: false });
});

test('a release outside of the pane', () => {
  const { gesture, calls } = lineOf();
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.move({ x: 50, y: 100 });
  gesture.release({ x: 50, y: -4 });
  expect(calls).toEqual(['drag 178.00', 'move 200.00', 'release 200.00 edge']);
});

test('the last move was outside of the pane: `edge`, also when the chart moved under the pointer before the release', () => {
  const { gesture, calls } = lineOf();
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.move({ x: 50, y: -40 });
  gesture.release({ x: 50, y: 60 });
  // Back inside with a move, it is at no end any more.
  gesture.press({ x: 50, y: 2 }, false);
  gesture.drag();
  gesture.move({ x: 50, y: -40 });
  gesture.move({ x: 50, y: 60 });
  gesture.release({ x: 50, y: 60 });
  expect(calls).toEqual([
    'drag 178.00',
    'move 300.00',
    'release 300.00 edge',
    'drag 298.00',
    'move 300.00',
    'move 240.00',
    'release 240.00',
  ]);
});

test('a press on nothing, and a move before the drag, do nothing', () => {
  const { gesture, calls, chart } = lineOf();
  gesture.press({ x: 50, y: 150 }, false);
  gesture.move({ x: 50, y: 160 });
  expect([gesture.drag(), gesture.release({ x: 50, y: 160 })]).toEqual([false, false]);
  gesture.press(DOWN, false);
  gesture.move({ x: 50, y: 123 });
  expect(calls).toEqual([]);
  expect(chart.held).toHaveLength(1);
});

test('a finger reaches farther, and can be told to tap first', () => {
  const { gesture, calls } = lineOf({ needsTap: true });
  const press = { x: 50, y: 130 };
  gesture.press(press, false);
  expect(gesture.release(press)).toBe(false);
  for (const drags of [false, true]) {
    gesture.press(press, true);
    expect([gesture.grabs(), gesture.drag()]).toEqual([drags, drags]);
    gesture.release(press);
    gesture.press(press, true);
    gesture.release(press);
  }
  expect(calls).toEqual(['press 170.00', 'drag 170.00', 'release 170.00', 'press 170.00']);
});

test('a hit without drag leaves the gesture to the chart', () => {
  const { gesture, calls, chart } = lineOf({ only: 'press' });
  gesture.press(DOWN, false);
  expect(gesture.drag()).toBe(false);
  expect(flags(gesture)).toEqual({ grabs: false, takes: false, holds: false });
  expect(gesture.release(DOWN)).toBe(false);
  expect([calls, chart.held, chart.watched]).toEqual([[], [], 0]);
});

test('a hit without press leaves the tap to the chart', () => {
  const calls: string[] = [];
  const { gesture, chart } = hitOf({ drag: () => holdOf(calls) });
  gesture.press(DOWN, false);
  expect(gesture.release(DOWN)).toBe(false);
  expect([calls, chart.held.length, chart.watches]).toEqual([[], 2, 0]);
});

test('the scale is held from the press to the end', () => {
  for (const drags of [true, false]) {
    const { gesture, chart, line } = lineOf();
    gesture.press(DOWN, false);
    expect(chart.held).toMatchObject([{ layer: line.layer, axis: { range: { min: 0, max: 300 } } }]);
    expect(chart.watches).toBe(1);
    if (drags) {
      gesture.drag();
    }
    gesture.move({ x: 50, y: 112 });
    expect(chart.held).toHaveLength(1);
    gesture.release({ x: 50, y: 112 });
    expect(chart.held.slice(1)).toEqual([null]);
    expect([chart.watched, chart.watches]).toEqual([1, 0]);
  }
});

test('the chart hears once that a drag begins, and before the module', () => {
  const { gesture, chart } = hitOf({
    drag: () => {
      expect([chart.drags, gesture.holds]).toEqual([1, true]);
      return holdOf([]);
    },
  });
  gesture.press(DOWN, false);
  expect(chart.drags).toBe(0);
  for (const y of [112, 102]) {
    gesture.drag();
    gesture.move({ x: 50, y });
  }
  gesture.release(DOWN);
  expect(chart.drags).toBe(1);

  const { gesture: other, chart: panned } = lineOf({ only: 'press' });
  other.press(DOWN, false);
  other.drag();
  expect(panned.drags).toBe(0);
});

describe('every reason ends it once', () => {
  for (const reason of ENDS) {
    test(reason, () => {
      const { gesture, calls, chart, line } = lineOf();
      gesture.press(DOWN, false);
      gesture.drag();
      chart.cancel(reason);
      const told = ['drag 178.00', `cancel ${reason}`];
      expect(calls).toEqual(told);
      expect(line.seen.value).toBe(180);
      expect([chart.held.length, chart.held[1], chart.watches]).toEqual([2, null, 0]);
      gesture.move({ x: 50, y: 100 });
      gesture.release({ x: 50, y: 100 });
      gesture.cancel(reason);
      expect(calls).toEqual(told);
      expect(chart.held).toHaveLength(2);
      // The next one works.
      gesture.press(DOWN, false);
      gesture.drag();
      gesture.release(DOWN);
      expect(calls.slice(2)).toEqual(['drag 178.00', 'release 178.00']);
    });
  }
});

test('after a cancel the pointer belongs to nobody until it is up', () => {
  for (const drags of [true, false]) {
    const { gesture, calls } = lineOf();
    gesture.press(DOWN, false);
    if (drags) {
      gesture.drag();
    }
    gesture.cancel('escape');
    calls.length = 0;
    expect(flags(gesture)).toEqual({ grabs: true, takes: true, holds: false });
    expect([gesture.drag(), gesture.release(DOWN)]).toEqual([true, true]);
    expect(calls).toEqual([]);
    expect(flags(gesture)).toEqual({ grabs: false, takes: false, holds: false });
    gesture.press(DOWN, false);
    gesture.release(DOWN);
    expect(calls).toEqual(['press 178.00']);
  }
});

test('after "input" the pointer is forgotten at once', () => {
  for (const reason of ENDS) {
    const { gesture } = lineOf();
    gesture.press(DOWN, false);
    gesture.drag();
    gesture.cancel('escape');
    // Also when something else has ended it before.
    gesture.cancel(reason);
    const forgotten = ['pointer', 'input', 'destroyed'].includes(reason);
    expect([reason, gesture.grabs(), gesture.takes(), gesture.release(DOWN)]).toEqual([
      reason,
      !forgotten,
      !forgotten,
      !forgotten,
    ]);
  }
});

test('a cancel before the 5 px calls nothing', () => {
  for (const options of [{}, { only: 'press' }] as const) {
    const { gesture, calls, chart } = lineOf(options);
    gesture.press(DOWN, false);
    gesture.cancel('symbol');
    expect(gesture.release(DOWN)).toBe(true);
    expect([calls, chart.watches, chart.held.at(-1) ?? null]).toEqual([[], 0, null]);
  }
});

test('a cancel while drag runs', () => {
  const calls: string[] = [];
  const { gesture, chart } = hitOf({
    drag() {
      calls.push('drag');
      chart.cancel('symbol');
      return holdOf(calls);
    },
  });
  gesture.press(DOWN, false);
  expect(gesture.drag()).toBe(true);
  gesture.move(DOWN);
  gesture.release(DOWN);
  expect(calls).toEqual(['drag', 'cancel symbol']);
  expect(chart.held).toHaveLength(2);
});

test('the pointer goes up while drag runs, and is forgotten while it runs', () => {
  for (const end of [
    (gesture: HitGesture) => gesture.release(DOWN),
    (gesture: HitGesture) => gesture.cancel('pointer'),
  ]) {
    const calls: string[] = [];
    const { gesture, chart } = hitOf({
      press: () => void calls.push('press'),
      drag() {
        end(gesture);
        return holdOf(calls);
      },
    });
    gesture.press(DOWN, false);
    gesture.drag();
    expect(calls).toEqual(['cancel pointer']);
    expect([gesture.takes(), chart.watches]).toEqual([false, 0]);
  }
});

test('a hold that ends itself in its own call hears of no second end', () => {
  for (const name of ['move', 'release', 'cancel'] as const) {
    const calls: string[] = [];
    const hold = holdOf(calls);
    const { gesture } = hitOf({
      drag: () => ({
        ...hold,
        [name](reason: string) {
          hold[name](reason);
          gesture.cancel('symbol');
        },
      }),
    });
    gesture.press(DOWN, false);
    gesture.drag();
    gesture.move(DOWN);
    if (name === 'cancel') {
      gesture.cancel('escape');
    }
    gesture.release(DOWN);
    const ends = { move: ['cancel symbol'], release: ['release'], cancel: ['cancel escape'] };
    expect(calls).toEqual(['move', ...ends[name]]);
  }
});

test('a second drag() of the same press starts nothing', () => {
  const { gesture, calls } = lineOf();
  gesture.press(DOWN, false);
  expect([gesture.drag(), gesture.drag()]).toEqual([true, true]);
  expect(calls).toEqual(['drag 178.00']);
});

test('another press ends a drag whose release got lost', () => {
  const { gesture, calls, chart } = lineOf();
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.press({ x: 50, y: 200 }, false);
  expect(calls).toEqual(['drag 178.00', 'cancel pointer']);
  expect([gesture.grabs(), chart.watches]).toEqual([false, 0]);
});

test('a press is dropped when the input goes while the drag before it is cancelled', () => {
  const { gesture, chart } = hitOf({ drag: () => ({ ...holdOf([]), cancel: () => gesture.cancel('input') }) });
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.press(DOWN, false);
  expect([gesture.grabs(), chart.watches, chart.held.at(-1)]).toEqual([false, 0, null]);
});

test('the picture goes, or the layer: cancel on the next move or release', () => {
  const gone = [null, drawnPanes(), { ...drawnPanes(), frames: [] }];
  for (const drawn of gone) {
    for (const next of ['move', 'release'] as const) {
      const { gesture, calls, chart } = lineOf();
      gesture.press(DOWN, false);
      gesture.drag();
      chart.drawn = drawn;
      gesture[next](DOWN);
      expect(calls).toEqual(['drag 178.00', 'cancel picture']);
      expect([gesture.takes(), chart.watches, chart.held.length]).toEqual([next === 'move', 0, 2]);
    }
    // Nobody can tell what a tap was meant for.
    const { gesture, calls, chart } = lineOf({ only: 'press' });
    gesture.press(DOWN, false);
    chart.drawn = drawn;
    expect(gesture.release(DOWN)).toBe(true);
    expect(calls).toEqual([]);
  }
});

for (const last of ['move', 'release'] as const) {
  test(`the scale fails while a ${last} asks for its value: one cancel, and no value that is none`, () => {
    const { gesture, calls, chart, line } = lineOf();
    gesture.press(DOWN, false);
    gesture.drag();
    // The chart hears of it at once, and ends the drag.
    const value = () => (gesture.cancel('picture'), NaN);
    chart.drawn = { ...chart.drawn!, frames: chart.drawn!.frames.map((frame) => ({ ...frame, value })) };
    gesture[last]({ x: 50, y: 110 });
    expect([calls, line.seen.value]).toEqual([['drag 178.00', 'cancel picture'], 180]);
  });
}

test('the scale fails in a call of the module inside of its move: the value of that call is put back', () => {
  const { gesture, calls, chart, line } = lineOf();
  gesture.press(DOWN, false);
  gesture.drag();
  const [frame, ...more] = chart.drawn!.frames;
  let asked = 0;
  // The first one is the value under the pointer.
  const value = (y: number) => (++asked < 2 ? frame!.value(y) : (gesture.cancel('picture'), NaN));
  chart.drawn = { ...chart.drawn!, frames: [{ ...frame!, value }, ...more] };
  // grabLine draws with the newest frame.
  line.layer.draw({ line() {} } as unknown as Painter, chart.drawn.frames[0]!);
  gesture.move({ x: 50, y: 112 });
  expect([calls, line.seen.value]).toEqual([['drag 178.00', 'move 188.00', 'cancel picture'], 180]);
  expect([flags(gesture), chart.held.length, chart.watches]).toEqual([
    { grabs: true, takes: true, holds: false },
    2,
    0,
  ]);
  gesture.move({ x: 50, y: 100 });
  gesture.release({ x: 50, y: 100 });
  expect(calls).toHaveLength(3);

  // Between two moves it is told at once.
  asked = -Infinity;
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.move({ x: 50, y: 122 });
  gesture.cancel('picture');
  expect([calls.at(-1), line.seen.value]).toEqual(['cancel picture', 180]);
});

test('a hit that changes the chart while it is asked is not pressed', () => {
  const act: ((of: ReturnType<typeof chartOf>) => void)[] = [
    ({ chart }) => (chart.drawn = null),
    ({ chart }) => (chart.drawn = drawnPanes()),
    // Destroyed, or the input is another one: this press would never end.
    ({ gesture }) => gesture.cancel('destroyed'),
  ];
  for (const change of act) {
    const layer: Layer = {
      draw() {},
      hit() {
        change(all);
        return { distance: 0, drag: () => holdOf([]) };
      },
    };
    const all = chartOf(layer);
    all.gesture.press(DOWN, false);
    expect([all.gesture.grabs(), all.chart.held, all.chart.watched]).toEqual([false, [], 0]);
  }
});

test('a pane above goes while the line below is held', () => {
  const line = grabLine(60);
  const { gesture, chart } = chartOf(line.layer);
  chart.drawn = drawnPanes({ own: [line.layer] });
  gesture.press({ x: 50, y: 342 }, false);
  expect(chart.held).toMatchObject([{ layer: line.layer, axis: { range: { min: 0, max: 100 } } }]);
  gesture.drag();
  gesture.move({ x: 50, y: 332 });
  chart.drawn = drawnPanes({ own: [line.layer], top: 0 });
  gesture.move({ x: 50, y: 32 });
  gesture.release({ x: 50, y: 32 });
  expect(line.seen.calls).toEqual(['drag 58.00', 'move 68.00', 'move 68.00', 'release 68.00']);
});

const ASK: HitList = { open: () => null };

/** With a title, and guarded or not. */
const titled = (
  value: number,
  title: string,
  more: Partial<Hit> = {},
  options: Parameters<typeof grabLine>[1] = {},
) => {
  const line = grabLine(value, options);
  return {
    line,
    layer: {
      ...line.layer,
      hit: (at, frame) => ({ ...(line.layer.hit!(at, frame) as Hit), title, ...more }),
    } satisfies Layer,
  };
};

test('a tap where several are opens the list with all of them, and presses none', () => {
  const [stop, line] = [titled(180, 'Stop', { guarded: ASK }), titled(182, 'Line')];
  const { gesture, chart } = chartOf(stop.layer, line.layer);
  for (const touch of [false, true]) {
    gesture.press(DOWN, touch);
    // Neither may be moved by mistake.
    expect([gesture.grabs(), gesture.release(DOWN)]).toEqual([false, true]);
  }
  expect(chart.chosen).toEqual([
    [['Line', 'Stop'], 'press'],
    [['Line', 'Stop'], 'press'],
  ]);
  expect(chart.lists).toEqual([ASK, ASK]);
  expect([stop.line.seen.calls, line.line.seen.calls, chart.held]).toEqual([[], [], []]);
});

test('the right button and a finger that has rested open the same one', () => {
  const [stop, line] = [titled(180, 'Stop', { guarded: ASK }, { menu: true }), titled(182, 'Line', {}, { menu: true })];
  const { gesture, chart } = chartOf(stop.layer, line.layer);
  expect([gesture.menu(DOWN), gesture.hasMenu(DOWN)]).toEqual([true, true]);
  gesture.press(DOWN, true);
  expect(gesture.release(DOWN, true)).toBe(true);
  expect(chart.chosen).toEqual([
    [['Line', 'Stop'], 'menu'],
    [['Line', 'Stop'], 'menu'],
  ]);
  expect([stop.line.seen.calls, line.line.seen.calls]).toEqual([[], []]);
});

test('a list without a menu in it: the menu of the browser stays away from a finger all the same', () => {
  const { gesture } = chartOf(titled(180, 'Stop', { guarded: ASK }).layer, titled(182, 'Line').layer);
  expect(gesture.hasMenu(DOWN)).toBe(true);
});

test('a drag there with one selected: its scale is held, and the list stays closed', () => {
  const [stop, line] = [titled(180, 'Stop', { guarded: ASK }), titled(182, 'Line', { selected: true })];
  const { gesture, chart } = chartOf(stop.layer, line.layer);
  gesture.press(DOWN, false);
  // A tap there asks, or nobody would get to the other one.
  gesture.release(DOWN);
  expect(chart.chosen.splice(0)).toHaveLength(1);
  chart.held.length = 0;
  gesture.press(DOWN, false);
  expect(chart.held).toMatchObject([{ layer: line.layer }]);
  expect(gesture.drag()).toBe(true);
  gesture.move({ x: 50, y: 112 });
  expect(gesture.release({ x: 50, y: 112 })).toBe(true);
  expect([stop.line.seen.calls, line.line.seen.calls]).toEqual([[], ['drag 178.00', 'move 188.00', 'release 188.00']]);
  expect([chart.held.length, chart.chosen]).toEqual([2, []]);
});

test('a drag there with none selected: the chart gets it, nothing is held', () => {
  const { gesture, chart } = chartOf(titled(180, 'Stop', { guarded: ASK }).layer, titled(182, 'Line').layer);
  gesture.press(DOWN, false);
  expect([gesture.drag(), gesture.release(DOWN)]).toEqual([false, false]);
  expect([chart.held, chart.watched, chart.chosen]).toEqual([[], 0, []]);
});

test('press of one layer, drag of another: a tap and a drag', () => {
  const [near, far] = [grabLine(178, { only: 'press' }), grabLine(180)];
  const { gesture, chart } = chartOf(far.layer, near.layer);
  gesture.press(DOWN, false);
  expect(chart.held).toMatchObject([{ layer: far.layer }]);
  expect(gesture.release(DOWN)).toBe(true);
  gesture.press(DOWN, false);
  gesture.drag();
  gesture.move({ x: 50, y: 112 });
  gesture.release({ x: 50, y: 112 });
  expect([near.seen.calls, far.seen.calls]).toEqual([
    ['press 178.00'],
    ['drag 178.00', 'move 188.00', 'release 188.00'],
  ]);
});

test('the keys of the press, and of every move', () => {
  const heard: unknown[] = [];
  const tell =
    (name: string) =>
    ({ shift, alt }: { shift: boolean; alt: boolean }) =>
      void heard.push([name, shift, alt]);
  const { gesture } = hitOf({
    press: tell('press'),
    drag: (at) => (tell('drag')(at), { move: tell('move'), release: tell('release'), cancel() {} }),
  });
  const [shift, alt] = [
    { shift: true, ctrl: false, alt: false },
    { shift: false, ctrl: false, alt: true },
  ];
  gesture.press({ ...DOWN, keys: shift }, false);
  gesture.release({ ...DOWN, keys: alt });
  gesture.press({ ...DOWN, keys: shift }, false);
  gesture.drag();
  gesture.move({ ...DOWN, keys: alt });
  gesture.release(DOWN);
  expect(heard).toEqual([
    ['press', true, false],
    ['drag', true, false],
    ['move', false, true],
    ['release', false, false],
  ]);
});

test('the cursor: the one of the hit, else what can be done with it', () => {
  const cursor = (hit: Partial<Hit>) => hitOf(hit).gesture.cursorAt(DOWN);
  const drag = () => holdOf([]);
  const press = () => {};
  expect([cursor({ cursor: 'grab', press, drag }), cursor({ press, drag }), cursor({ drag })]).toEqual([
    'grab',
    'ns-resize',
    'ns-resize',
  ]);
  expect([cursor({ press }), cursor({}), cursor({ distance: 7, press })]).toEqual(['pointer', undefined, undefined]);
  // As far as a mouse reaches.
  const { gesture } = lineOf();
  expect([114, 113.9].map((y) => gesture.cursorAt({ x: 50, y }))).toEqual(['ns-resize', undefined]);
});
