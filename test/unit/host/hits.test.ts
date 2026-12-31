import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { guardHits } from '../../../src/host/guard-hit.ts';
import type { Hit, Hold, Layer, ModuleChart } from '../../../src/module-types.ts';
import { drawnPanes } from '../../helpers/drawn-panes.ts';
import { FakeChart, fakeModule, fullModule, labels, row } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};

const at = { x: 10, y: 120, value: 180, reach: 6, touch: false, index: -36, shift: false, ctrl: false, alt: false };
const [frame] = drawnPanes().frames;
const whole: Hold = { move() {}, release() {}, cancel() {} };

type Name = 'press' | 'drag' | 'move' | 'release' | 'cancel';

/** A module whose layer is hit everywhere. `calls` has what it hears, in order. */
function hitModule({
  act = {},
  attach,
}: { act?: Partial<Record<Name, () => unknown>>; attach?(chart: ModuleChart): void } = {}) {
  const calls: string[] = [];
  const tell = (name: Name, more = '') => {
    calls.push(name + more);
    act[name]?.();
  };
  let remove!: () => void;
  const module = fakeModule('bad', (chart) => {
    attach?.(chart);
    remove = chart.main.addLayer({
      draw() {},
      hit: () => ({
        distance: 0,
        press: () => tell('press'),
        drag() {
          tell('drag');
          return {
            move: () => tell('move'),
            release: () => tell('release'),
            cancel: (reason) => tell('cancel', ` ${reason}`),
          };
        },
      }),
    });
    return () => void calls.push('cleaned');
  });
  return Object.assign(module, { calls, remove: () => remove() });
}

/** Asks the first layer of the chart, as the chart itself does. */
const askAll = ({ host }: FakeChart) => host.panes[0]!.layers[0]!.hit!(at, frame!) as readonly Hit[];
const ask = (chart: FakeChart) => askAll(chart)[0] ?? null;

function chartWith(...modules: ReturnType<typeof fakeModule>[]): FakeChart {
  const chart = new FakeChart();
  chart.host.set([...modules, fullModule('b')]);
  return chart;
}

const expectOnlyBad = (chart: FakeChart) => {
  expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'bad' }]);
  expect(chart.host.failed).toEqual(['bad']);
  expect(labels(chart.host)).toEqual([['b'], ['b']]);
};

test('a hit reaches the chart, and every call the module', () => {
  const module = hitModule();
  const chart = chartWith(module);
  const hit = ask(chart)!;
  expect(hit).toMatchObject({ distance: 0, cursor: undefined });
  hit.press!(at);
  const hold = hit.drag!(at);
  hold.move(at);
  hold.release({ ...at, edge: true });
  expect(module.calls).toEqual(['press', 'drag', 'move', 'release']);
  expect(chart.errors).toEqual([]);
});

test('a layer without hit, or with none here, has none', () => {
  for (const hit of [undefined, () => null, () => undefined] as unknown as Layer['hit'][]) {
    expect(ask(chartWith(fakeModule('a', ({ main }) => void main.addLayer({ draw() {}, hit }))))).toBeNull();
  }
});

describe('a throw in', () => {
  const heard: Record<Name, string[]> = {
    press: ['press', 'cleaned'],
    drag: ['press', 'drag', 'cleaned'],
    // It still has to put back what was there.
    move: ['press', 'drag', 'move', 'cancel module', 'cleaned'],
    release: ['press', 'drag', 'move', 'release', 'cleaned'],
    cancel: ['press', 'drag', 'move', 'cancel escape', 'cleaned'],
  };
  for (const name of Object.keys(heard) as Name[]) {
    test(`${name}: the module is gone, reported once`, () => {
      const module = hitModule({ act: { [name]: fail } });
      const chart = chartWith(module);
      const hit = ask(chart)!;
      hit.press!(at);
      const hold = hit.drag!(at);
      hold.move(at);
      if (name === 'cancel') {
        hold.cancel('escape');
      }
      hold.release({ ...at, edge: false });
      expect(module.calls).toEqual(heard[name]);
      expectOnlyBad(chart);
      expect(chart.errors[0]!.cause).toBe(boom);
    });
  }

  for (const [what, hit] of [
    ['hit', fail],
    [
      'the distance of a hit',
      () => ({
        get distance() {
          return fail();
        },
      }),
    ],
    [
      'the cursor of a hit',
      () => ({
        distance: 0,
        get cursor() {
          return fail();
        },
      }),
    ],
    ['the press of a hit, which is no function', () => ({ distance: 0, press: 5 })],
  ] as [string, NonNullable<Layer['hit']>][]) {
    test(`${what}: the module is gone, and the chart goes on without a hit`, () => {
      const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
      expect(ask(chart)).toBeNull();
      expectOnlyBad(chart);
    });
  }
});

test('an async function that rejects is a failure too', async () => {
  const rejects = () => Promise.reject(boom);
  const hits = [rejects, () => ({ distance: 0, press: rejects })] as unknown as NonNullable<Layer['hit']>[];
  for (const hit of hits) {
    const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
    ask(chart)?.press?.(at);
    await vi.waitFor(() => expectOnlyBad(chart));
  }
  for (const name of ['move', 'release', 'cancel'] as const) {
    const hit = () => ({ distance: 0, drag: () => ({ ...whole, [name]: rejects }) });
    const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
    const hold: Record<typeof name, (given: never) => void> = ask(chart)!.drag!(at);
    hold[name](at as never);
    await vi.waitFor(() => expectOnlyBad(chart));
  }
});

test('a hit is read once: the distance as a number, the cursor as a text', () => {
  const read = (hit: object) => {
    const { distance, cursor } = ask(
      chartWith(fakeModule('a', ({ main }) => void main.addLayer({ draw() {}, hit: () => hit as Hit }))),
    )!;
    return [distance, cursor];
  };
  expect(read({ distance: '3', cursor: 5 })).toEqual([3, '5']);
  // Nothing is no distance of 0.
  expect([read({ distance: null }), read({})]).toEqual([
    [NaN, undefined],
    [NaN, undefined],
  ]);
  let reads = 0;
  const hit = {
    get distance() {
      return reads++;
    },
  };
  expect([read(hit), reads]).toEqual([[0, undefined], 1]);
});

test('several hits, each read once, null is left out', () => {
  let reads = 0;
  const counted = {
    get distance() {
      return reads++;
    },
  };
  const hits = [counted, null, { distance: 3, icon: 5, selected: 1, covers: 'yes', guarded: null }] as unknown as Hit[];
  const chart = chartWith(fakeModule('a', ({ main }) => void main.addLayer({ draw() {}, hit: () => hits })));
  const given = askAll(chart);
  expect(given).toMatchObject([
    { distance: 0, icon: undefined, selected: false, covers: false, inside: false, guarded: undefined },
    { distance: 3, icon: '5', selected: true, covers: true, inside: false, guarded: undefined },
  ]);
  expect([given.length, given.map(({ distance }) => distance), reads]).toEqual([2, [0, 3], 1]);
});

test('a wrong one among them fails the module', () => {
  const hits = [
    { distance: 0 },
    {
      get distance() {
        return fail();
      },
    },
  ];
  const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit: () => hits }))));
  expect(askAll(chart)).toEqual([]);
  expectOnlyBad(chart);
});

test('a title is read again, and is gone with the layer', () => {
  let title: unknown = 'a';
  let remove!: () => void;
  const layer = {
    draw() {},
    hit: () => ({
      distance: 0,
      get title() {
        return title as string;
      },
    }),
  };
  const chart = chartWith(fakeModule('a', ({ main }) => void (remove = main.addLayer(layer))));
  const hit = ask(chart)!;
  expect(hit.title).toBe('a');
  title = 5;
  expect(hit.title).toBe('5');
  title = null;
  expect(hit.title).toBeUndefined();
  title = 'b';
  remove();
  expect(hit.title).toBeUndefined();
  expect(chart.errors).toEqual([]);
});

test('a title that throws later fails the module once', () => {
  const hit = () => ({
    distance: 0,
    get title() {
      return fail();
    },
  });
  const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
  const given = ask(chart)!;
  expect(chart.errors).toEqual([]);
  expect([given.title, given.title]).toEqual([undefined, undefined]);
  expectOnlyBad(chart);
});

test('a hit and a hold can be objects of a class', () => {
  const calls: string[] = [];
  class Own {
    readonly distance = 0;
    readonly name = 'own';
    press() {
      calls.push(`${this.name} press`);
    }
    drag() {
      return this;
    }
    move() {
      calls.push(`${this.name} move`);
    }
    release() {
      calls.push(`${this.name} release`);
    }
    cancel() {
      calls.push(`${this.name} cancel`);
    }
  }
  const chart = chartWith(fakeModule('a', ({ main }) => void main.addLayer({ draw() {}, hit: () => new Own() })));
  const hit = ask(chart)!;
  hit.press!(at);
  const hold = hit.drag!(at);
  hold.move(at);
  hold.release({ ...at, edge: false });
  hit.drag!(at).cancel('escape');
  expect(calls).toEqual(['own press', 'own move', 'own release', 'own cancel']);
  expect(chart.errors).toEqual([]);
});

for (const [what, given] of [
  ['nothing', undefined],
  ['null', null],
  ['a promise', Promise.resolve(whole)],
  ...Object.keys(whole).map((name) => [`a hold without ${name}`, { ...whole, [name]: undefined }]),
] as [string, unknown][]) {
  test(`drag that returns ${what}: module-failed`, () => {
    const hit = () => ({ distance: 0, drag: () => given as Hold });
    const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
    const hold = ask(chart)!.drag!(at);
    expectOnlyBad(chart);
    expect(chart.errors[0]!.cause).toBeInstanceOf(TypeError);
    // The chart can go on with it as with any other.
    hold.move(at);
    hold.release({ ...at, edge: false });
    expect(chart.errors).toHaveLength(1);
  });
}

test('an async drag that rejects: module-failed, and the console has the reason', async () => {
  const hit = () => ({ distance: 0, drag: () => Promise.reject(boom) as unknown as Hold });
  const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
  ask(chart)!.drag!(at);
  expectOnlyBad(chart);
  await vi.waitFor(() => expect(log.mock.calls).toEqual([[expect.any(String), boom]]));
  log.mockReset();
});

test('exactly one end, whatever the chart calls', () => {
  const end = {
    release: (hold: Hold) => hold.release({ ...at, edge: false }),
    cancel: (hold: Hold) => hold.cancel('escape'),
  };
  for (const [first, told] of [
    ['release', 'release'],
    ['cancel', 'cancel escape'],
  ] as const) {
    const module = hitModule();
    const chart = chartWith(module);
    const hold = ask(chart)!.drag!(at);
    end[first](hold);
    end.release(hold);
    end.cancel(hold);
    hold.move(at);
    chart.host.set([]);
    expect(module.calls).toEqual(['drag', told, 'cleaned']);
  }
});

test('a module that leaves while it holds: cancel "module", then its cleanup', () => {
  const module = hitModule({ act: { cancel: () => module.charts[0]!.reportError('not put back') } });
  const chart = chartWith(module);
  const hold = ask(chart)!.drag!(at);
  chart.host.set([]);
  hold.move(at);
  hold.release({ ...at, edge: false });
  expect(module.calls).toEqual(['drag', 'cancel module', 'cleaned']);
  // It can still say so, as in its cleanup.
  expect(chart.errors).toMatchObject([{ code: 'module-error', module: 'bad', cause: 'not put back' }]);
});

test('a module does not keep what has ended', () => {
  const open = new Set<(reason: string) => void>();
  const calls = { open, run: (run: () => void) => (run(), true), guard: <T>(run: () => T) => run() };
  const { drag } = guardHits({ distance: 0, drag: () => whole }, () => true, calls)[0]!;
  for (const end of [(hold: Hold) => hold.release({ ...at, edge: false }), (hold: Hold) => hold.cancel('escape')]) {
    const hold = drag!(at);
    expect(open.size).toBe(1);
    end(hold);
    expect(open.size).toBe(0);
  }
});

test('a cancel that throws while its module leaves is reported, and what the cleanup throws after it is logged', () => {
  const second = new Error('second');
  const module = hitModule({ act: { cancel: fail } });
  module.cleanup.mockImplementation(() => {
    throw second;
  });
  const chart = chartWith(module);
  ask(chart)!.drag!(at);
  chart.host.set([]);
  expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'bad', cause: boom }]);
  expect(log.mock.calls).toEqual([[expect.any(String), second]]);
  log.mockReset();
});

test('a module that leaves while its drag runs: the hold that comes afterwards is cancelled', () => {
  const module = hitModule({ act: { drag: () => chart.host.set([]) } });
  const chart = chartWith(module);
  const hold = ask(chart)!.drag!(at);
  expect(module.calls).toEqual(['drag', 'cleaned', 'cancel module']);
  hold.release({ ...at, edge: false });
  expect(module.calls).toHaveLength(3);
});

test('a layer that was taken back is not asked and not pressed', () => {
  const module = hitModule();
  const chart = chartWith(module);
  const [layer] = chart.host.panes[0]!.layers;
  const hit = ask(chart)!;
  module.remove();
  expect(layer!.hit!(at, frame!)).toEqual([]);
  hit.press!(at);
  const hold = hit.drag!(at);
  hold.move(at);
  hold.release({ ...at, edge: false });
  expect(module.calls).toEqual([]);
  expect(chart.errors).toEqual([]);
});

test('a layer that is taken back while it is held: cancel "picture", before the next frame shows it', () => {
  for (const next of ['move', 'release'] as const) {
    const module = hitModule();
    const chart = chartWith(module);
    const hold = ask(chart)!.drag!(at);
    module.remove();
    hold[next]({ ...at, edge: false });
    hold.release({ ...at, edge: false });
    expect(module.calls).toEqual(['drag', 'cancel picture']);
  }
});

/** A module with this menu, and whether it takes the gesture. */
const menuOf = (menu: () => unknown) => {
  const hit = () => ({ distance: 0, menu: menu as () => boolean });
  const chart = chartWith(fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { hit }))));
  return { chart, menu: ask(chart)!.menu! };
};

test('a throw in menu: the module is gone, not taken', async () => {
  const { chart, menu } = menuOf(fail);
  expect(menu(at)).toBe(false);
  expectOnlyBad(chart);
  expect(chart.errors[0]!.cause).toBe(boom);
  // Nobody has it any more.
  expect(menu(at)).toBe(false);
  expect(chart.errors).toHaveLength(1);

  const { chart: later, menu: rejects } = menuOf(() => Promise.reject(boom));
  expect(rejects(at)).toBe(false);
  await vi.waitFor(() => expectOnlyBad(later));
});

test('a menu that returns nothing, 1 or a promise is not taken; one that takes its module out and returns true is', () => {
  for (const given of [undefined, 1, Promise.resolve(true), false]) {
    expect(menuOf(() => given).menu(at)).toBe(false);
  }
  const heard: unknown[] = [];
  const { chart, menu } = menuOf(function (this: Hit, ...given: unknown[]) {
    heard.push(this.distance, ...given);
    chart.host.set([]);
    return true;
  } as () => boolean);
  expect(menu(at)).toBe(true);
  expect(heard).toEqual([0, at]);
  // It has left.
  expect(menu(at)).toBe(false);
  expect([heard.length, chart.errors]).toEqual([2, []]);
});

test('a hit without a menu has none', () => {
  expect(ask(chartWith(hitModule()))!.menu).toBeUndefined();
});

test('items of a hit: asked with its own `this`, none when it throws or has left', () => {
  const ran: string[] = [];
  const given = [
    { key: 'a', label: 'A', run: () => void ran.push('a') },
    { key: 'b', label: 'B', run: fail },
  ];
  const hit = {
    distance: 0,
    own: given,
    items: function (this: { own: typeof given }) {
      return this.own;
    },
  };
  let has = true;
  const failures: unknown[] = [];
  const calls = {
    open: new Set<(reason: string) => void>(),
    guard: <T>(run: () => T) => run(),
    run(run: () => void) {
      try {
        run();
        return true;
      } catch (error) {
        return !failures.push(error);
      }
    },
  };
  const itemsOf = (own: Hit) => {
    const { items } = guardHits(own, () => has, calls)[0]!;
    return typeof items === 'function' ? items(at) : items;
  };
  const items = itemsOf(hit as Hit) as typeof given;
  expect(items).toMatchObject([
    { key: 'a', label: 'A' },
    { key: 'b', label: 'B' },
  ]);
  for (const { run } of items) {
    run();
  }
  expect([ran, failures.splice(0)]).toEqual([['a'], [boom]]);
  expect(itemsOf({ distance: 0, items: () => null } as unknown as Hit)).toEqual([]);
  expect(itemsOf({ distance: 0, items: 'row' })).toBe('row');
  expect([itemsOf({ distance: 0, items: fail }), failures]).toEqual([[], [boom]]);
  has = false;
  expect(itemsOf(hit as Hit)).toEqual([]);
  // The menu can still be open.
  for (const { run } of items) {
    run();
  }
  expect([ran, failures]).toEqual([['a'], [boom]]);
});
