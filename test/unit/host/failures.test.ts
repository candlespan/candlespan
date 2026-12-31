import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FormatFailure } from '../../../src/chart/price-format.ts';
import { ModuleFailure } from '../../../src/host/attached-module.ts';
import type { Layer, ModuleChart } from '../../../src/module-types.ts';
import { ChartError } from '../../../src/types.ts';
import {
  element,
  elementNames,
  FakeChart,
  fakeModule,
  fullModule,
  labels,
  row,
  themeOf,
} from '../../helpers/fake-module.ts';
import type { PlainLayer } from '../../helpers/plain-layer.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());
/** For the tests in which something has to be in the console. */
const logged = () => log.mock.calls.splice(0);

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};

/** Where a module throws, and what makes the chart call it. */
const places: [string, (chart: ModuleChart) => void | (() => void), (chart: FakeChart) => void][] = [
  ['attach', fail, () => {}],
  ['watch, the first call', ({ watch }) => watch(fail), () => {}],
  [
    'watch, a later call',
    ({ watch }) => watch(({ symbol }) => symbol === 'MSFT' && fail()),
    (chart) => chart.update({ symbol: 'MSFT' }),
  ],
  ...(['update', 'range', 'draw', 'legend'] as const).map((name): (typeof places)[number] => [
    name,
    ({ main }) => void main.addLayer(row('bad', { [name]: fail })),
    (chart) => chart.frame(),
  ]),
  ...(['order', 'history'] as const).map((name): (typeof places)[number] => [
    `the property ${name}`,
    ({ main }) => void main.addLayer(Object.defineProperty(row('bad'), name, { get: fail })),
    (chart) => {
      try {
        void chart.host.panes[0]!.layers.map((layer) => layer[name]);
      } catch (error) {
        chart.host.fail(error as ModuleFailure);
      }
    },
  ]),
  ['format', ({ addPane }) => void addPane({ format: fail }), (chart) => chart.frame()],
  [
    'run',
    ({ main }) => {
      const actions = [{ icon: 'remove' as const, label: 'Remove', run: fail }];
      main.addLayer(row('bad', { legend: () => ({ label: 'bad', values: [], actions }) }));
    },
    ({ host }) => host.panes[0]!.layers.forEach((layer) => layer.legend!(0)?.actions?.[0]!.run(element('button'))),
  ],
];

for (const [place, attach, act] of places) {
  test(`a throw in ${place}`, () => {
    const chart = new FakeChart();
    const { host } = chart;
    const bad = fakeModule('bad', (own) => {
      own.addElement('top', element('bad'));
      own.addPane();
      own.setTheme(themeOf('bad'));
      return attach(own);
    });
    const [a, b] = [fullModule('a'), fullModule('b')];
    host.set([a, bad, b]);
    act(chart);
    chart.frame();
    expect(chart.errors).toHaveLength(1);
    expect(chart.errors[0]).toBeInstanceOf(ChartError);
    expect(chart.errors[0]).toMatchObject({ code: 'module-failed', cause: boom });
    expect(chart.errors[0]!.message).toBe('Module "bad" failed: boom');
    expect(host.failed).toEqual(['bad']);
    expect(host.theme).toBeUndefined();
    expect(labels(host)).toEqual([['a', 'b'], ['a'], ['b']]);
    expect(elementNames(host)).toEqual(['a', 'b']);
    expect([a, b].flatMap((each) => each.cleanup.mock.calls)).toEqual([]);
    // Without a cleanup to run if attach never returned one.
    expect(bad.cleanup).toHaveBeenCalledTimes(place === 'attach' ? 0 : 1);
  });
}

describe('a price format of the page that throws', () => {
  const failure = new FormatFailure(boom, '1.00');
  const broken = () => {
    const chart = new FakeChart();
    chart.formatPrice = () => {
      throw failure;
    };
    return chart;
  };

  // What is called outside of a frame.
  const outside: [string, (chart: ModuleChart, ask: () => void) => void, (chart: FakeChart) => void][] = [
    ['attach', (_, ask) => ask(), () => {}],
    ['watch, the first call', ({ watch }, ask) => watch(ask), () => {}],
    [
      'watch, a later call',
      ({ watch }, ask) => watch(({ symbol }) => symbol === 'MSFT' && ask()),
      (chart) => chart.update({ symbol: 'MSFT' }),
    ],
    [
      'run',
      ({ main }, ask) => {
        const actions = [{ icon: 'remove' as const, label: 'Remove', run: ask }];
        main.addLayer(row('a', { legend: () => ({ label: 'a', values: [], actions }) }));
      },
      ({ host }) => host.panes[0]!.layers.forEach((layer) => layer.legend!(0)?.actions?.[0]!.run(element('button'))),
    ],
    [
      'watch, called from a draw',
      ({ main, watch, update }, ask) => {
        watch(({ symbol }) => symbol === 'MSFT' && ask());
        main.addLayer(row('b', { draw: () => update({ symbol: 'MSFT' }) }));
      },
      (chart) => chart.frame(),
    ],
  ];
  for (const [place, attach, act] of outside) {
    test(`in ${place}: the module gets the usual text and stays`, () => {
      const chart = broken();
      const texts: string[] = [];
      const a = fakeModule('a', (own) => attach(own, () => void texts.push(own.main.format(1))));
      chart.host.set([a]);
      act(chart);
      expect(texts).toEqual(['1.00']);
      expect(chart.formatFailures).toEqual([failure]);
      expect([chart.errors, chart.host.failed, a.cleanup.mock.calls]).toEqual([[], [], []]);
    });
  }

  test('after a frame that it has stopped, too', () => {
    const chart = broken();
    const a = fakeModule('a', ({ main }) => void main.addLayer(row('a', { draw: () => void main.format(1) })));
    chart.host.set([a]);
    expect(() => chart.frame()).toThrow(failure);
    expect(a.charts[0]!.main.format(1)).toBe('1.00');
  });

  test('another error is one of the module', () => {
    const chart = new FakeChart();
    chart.formatPrice = fail;
    chart.host.set([fakeModule('a', ({ main }) => void main.format(1))]);
    expect(chart.formatFailures).toEqual([]);
    expect(chart.host.failed).toEqual(['a']);
  });
});

test('a price format of the page that throws fails the frame, not the module that asked for the text', () => {
  const chart = new FakeChart();
  const failure = new FormatFailure(boom, '1.00');
  chart.formatPrice = () => {
    throw failure;
  };
  const a = fakeModule('a', ({ main }) => void main.addLayer(row('a', { draw: () => void main.format(1) })));
  chart.host.set([a]);
  expect(() => chart.frame()).toThrow(failure);
  expect(chart.errors).toEqual([]);
  expect(chart.host.failed).toEqual([]);
  expect(labels(chart.host)).toEqual([['a']]);
});

test('a throw in cleanup: the module is gone, the others stay, one report', () => {
  const chart = new FakeChart();
  const [a, b] = [fullModule('a'), fullModule('b')];
  const bad = fakeModule('bad', (own) => {
    own.main.addLayer(row('bad'));
    return fail;
  });
  chart.host.set([a, bad, b]);
  chart.host.set([a, b]);
  expect(chart.errors).toMatchObject([{ code: 'module-failed', message: 'Module "bad" failed: boom', cause: boom }]);
  expect(labels(chart.host)).toEqual([['a', 'b'], ['a'], ['b']]);
  // It is not in the list any more, so the trader misses nothing.
  expect(chart.host.failed).toEqual([]);
});

test('a cleanup that throws in destroy: the others are cleaned up, and it is logged, not reported', () => {
  const chart = new FakeChart();
  const a = fullModule('a');
  chart.host.set([a, fakeModule('bad', () => fail)]);
  chart.host.destroy();
  expect(a.cleanup).toHaveBeenCalledTimes(1);
  expect(chart.errors).toEqual([]);
  expect(logged()).toMatchObject([[{ code: 'module-failed', cause: boom }]]);
});

test('a failed module stays out for the same entry and comes back for a new object', () => {
  const chart = new FakeChart();
  const broken = { now: true };
  const create = () => fakeModule('a', ({ main }) => (broken.now ? fail() : void main.addLayer(row('a'))));
  const [first, b] = [create(), fullModule('b')];
  chart.host.set([first]);
  broken.now = false;
  chart.host.set([first, b]);
  expect(first.charts).toHaveLength(1);
  expect(chart.host.failed).toEqual(['a']);
  chart.host.set([create(), b]);
  expect(chart.host.failed).toEqual([]);
  expect(labels(chart.host)).toEqual([['a', 'b'], ['b']]);
  // Or for the same object after a list without it.
  chart.host.set([first]);
  expect(chart.host.failed).toEqual([]);
  expect(chart.errors).toHaveLength(1);
});

test('a cleanup that throws after another failure is logged and hides nothing', () => {
  const chart = new FakeChart();
  const second = new Error('second');
  chart.host.set([
    fakeModule('bad', ({ main }) => {
      main.addLayer(row('bad', { draw: fail }));
      return () => {
        throw second;
      };
    }),
  ]);
  chart.frame();
  expect(chart.errors).toMatchObject([{ cause: boom }]);
  expect(chart.host.failed).toEqual(['bad']);
  expect(logged()).toEqual([[expect.any(String), second]]);
});

test('reportError reports and keeps the module', () => {
  const chart = new FakeChart();
  const a = fullModule('a');
  chart.host.set([a]);
  a.charts[0]!.reportError(boom);
  a.charts[0]!.reportError('offline');
  expect(chart.errors).toMatchObject([
    { code: 'module-error', module: 'a', message: 'Module "a": boom', cause: boom },
    { code: 'module-error', module: 'a', message: 'Module "a": offline', cause: 'offline' },
  ]);
  expect(chart.host.failed).toEqual([]);
  expect(labels(chart.host)).toEqual([['a'], ['a']]);
  expect(a.cleanup).not.toHaveBeenCalled();
});

test('an error names the module that is gone, for every way to lose one', async () => {
  const chart = new FakeChart();
  const last = fakeModule('cleanup', () => fail);
  chart.host.set([
    fakeModule('attach', fail),
    fakeModule('draw', ({ main }) => void main.addLayer(row('draw', { draw: fail }))),
    last,
    () => Promise.resolve(fakeModule('lazy', fail)),
    // Nobody knows the name of what never arrived.
    () => Promise.reject(boom),
  ]);
  chart.frame();
  await vi.waitFor(() => expect(chart.errors).toHaveLength(4));
  chart.host.set([]);
  const told = chart.errors.map(({ code, module }) => [code, module]);
  const names = ['attach', 'draw', 'lazy', undefined, 'cleanup'];
  expect(told).toEqual(names.map((name) => ['module-failed', name]));
});

test('a second failure of the same module, and one of another host, are logged and change nothing', () => {
  const [one, two] = [new FakeChart(), new FakeChart()];
  const bad = fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { draw: fail })));
  one.host.set([bad]);
  two.host.set([bad]);
  let failure: ModuleFailure | undefined;
  try {
    one.host.panes[0]!.layers[0]!.draw({} as never, {} as never);
  } catch (error) {
    failure = error as ModuleFailure;
  }
  expect(failure).toBeInstanceOf(ModuleFailure);
  expect(failure!.module.name).toBe('bad');
  two.host.fail(failure!);
  expect(two.host.failed).toEqual([]);
  one.host.fail(failure!);
  one.host.fail(failure!);
  expect(one.host.failed).toEqual(['bad']);
  expect([one.errors, two.errors].map((each) => each.length)).toEqual([1, 0]);
  expect(logged()).toEqual([
    [expect.any(String), boom],
    [expect.any(String), boom],
  ]);
});

test('format called by the module itself throws what its own function throws', () => {
  const chart = new FakeChart();
  const a = fakeModule('a');
  chart.host.set([a]);
  const pane = a.charts[0]!.addPane({ format: fail });
  expect(() => pane.format(1)).toThrow(boom);
  expect(chart.host.failed).toEqual([]);
});

// What the chart cannot use has to throw while the module is being called. Later it would be the chart that fails.
for (const [name, part] of [
  ['actions that are no list', { actions: 'none' }],
  ['values that are missing', { values: undefined }],
  ['a value that is missing', { values: [null] }],
  ['a text that is no text', { values: [{ text: Object.create(null), color: 'red' }] }],
] as const) {
  test(`a legend row with ${name} is a failure of the module`, () => {
    const chart = new FakeChart();
    const legend = (() => ({ label: 'bad', values: [], ...part })) as unknown as PlainLayer['legend'];
    chart.host.set([fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { legend }))), fullModule('b')]);
    chart.frame();
    expect(chart.host.failed).toEqual(['bad']);
  });
}

for (const [what, layer] of [
  [
    'a range with a getter that throws',
    {
      range: () => ({
        get min() {
          return fail();
        },
        max: 1,
      }),
    },
  ],
  ['a history that cannot become a number', { history: Symbol('many') }],
  [
    'an icon that is no text',
    {
      legend: () => ({ label: 'bad', values: [], actions: [{ icon: Object.create(null), label: 'Remove', run() {} }] }),
    },
  ],
] as [string, Partial<PlainLayer>][]) {
  test(`${what} is a failure of the module`, () => {
    const chart = new FakeChart();
    chart.host.set([fakeModule('bad', ({ main }) => void main.addLayer(row('bad', layer))), fullModule('b')]);
    chart.frame();
    expect(chart.host.failed).toEqual(['bad']);
    expect(labels(chart.host)).toEqual([['b'], ['b']]);
  });
}

for (const [what, view] of [
  ['is a plain function', undefined],
  ['has a drawing of its own', { create: fail, read: fail }],
] as const) {
  test(`a legend that ${what} is a failure that says what is missing`, () => {
    const chart = new FakeChart();
    const legend = Object.assign(() => ({ label: 'bad', values: [] }), { view }) as unknown as Layer['legend'];
    chart.host.set([fakeModule('bad', ({ main }) => void main.addLayer({ draw() {}, legend })), fullModule('b')]);
    chart.frame();
    expect(chart.host.failed).toEqual(['bad']);
    expect(chart.errors[0]!.message).toBe(
      'Module "bad" failed: The legend of a layer needs `legendRows` of @candlespan/core/legend-rows',
    );
    expect(labels(chart.host)).toEqual([['b'], ['b']]);
  });
}

test('a range that is no range reaches the chart as it is, and counts for nothing there', () => {
  const chart = new FakeChart();
  const ranges = [{ min: null, max: 100 }, null, undefined, {}] as unknown as { min: number; max: number }[];
  chart.host.set([
    fakeModule('a', ({ main }) => ranges.forEach((range) => main.addLayer(row('a', { range: () => range })))),
  ]);
  // Not as numbers: null would become a price of 0.
  expect(chart.host.panes[0]!.layers.map((layer) => layer.range!(0, 1))).toEqual([
    { min: null, max: 100 },
    null,
    null,
    {},
  ]);
});

test('a format gives a text, and one that cannot is a failure of the module', () => {
  const chart = new FakeChart();
  const formats = [() => 5, () => Object.create(null)] as unknown as ((value: number) => string)[];
  const [a, bad] = formats.map((format, i) => fakeModule(`${i}`, ({ addPane }) => void addPane({ format })));
  chart.host.set([a!, bad!]);
  expect(chart.host.panes[1]!.format!(1)).toBe('5');
  chart.frame();
  expect(chart.host.failed).toEqual(['1']);
});

test('addElement without an element is a failure of the module', () => {
  const chart = new FakeChart();
  const addButton = ({ addElement }: ModuleChart) =>
    (addElement as unknown as (element: unknown) => void)(element('button'));
  chart.host.set([fakeModule('bad', addButton), fullModule('b')]);
  expect(chart.host.failed).toEqual(['bad']);
  expect(elementNames(chart.host)).toEqual(['b']);
});

const revoked = () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
};

/** A module can throw anything, and none of these can be turned into a text. */
const unspeakable: [string, unknown][] = [
  ['an object without a prototype', Object.create(null)],
  ['an error whose message throws', Object.defineProperty(new Error(), 'message', { get: fail })],
  ['an error whose message is no text', Object.assign(new Error(), { message: Object.create(null) })],
  ['a revoked proxy, for which even `instanceof` throws', revoked()],
];

for (const [what, value] of unspeakable) {
  const act = (): never => {
    throw value;
  };

  for (const place of ['attach', 'draw', 'watch'] as const) {
    test(`${what}, thrown in ${place}: the module leaves completely, and the others stay`, () => {
      const chart = new FakeChart();
      const heard = vi.fn();
      const bad = fakeModule('bad', ({ main, watch }) => {
        watch(heard);
        main.addLayer(row('bad', { draw: () => place === 'draw' && act() }));
        watch(({ symbol }) => place === 'watch' && symbol === 'MSFT' && act());
        if (place === 'attach') {
          act();
        }
      });
      chart.host.set([bad, fullModule('b')]);
      chart.update({ symbol: 'MSFT' });
      chart.frame();
      expect(chart.host.failed).toEqual(['bad']);
      expect(labels(chart.host)).toEqual([['b'], ['b']]);
      expect(bad.cleanup).toHaveBeenCalledTimes(place === 'attach' ? 0 : 1);
      expect(chart.watchers).toBe(0);
      expect(chart.errors.map((error) => error.message)).toEqual(['Module "bad" failed: unknown reason']);
      expect(chart.errors[0]!.cause === value).toBe(true);
    });
  }

  test(`${what}, given to reportError: it is reported, and nothing is thrown at the module`, () => {
    const chart = new FakeChart();
    const a = fullModule('a');
    chart.host.set([a]);
    a.charts[0]!.reportError(value);
    expect(chart.errors.map((error) => error.message)).toEqual(['Module "a": unknown reason']);
    expect(chart.host.failed).toEqual([]);
  });

  test(`${what}, from a lazy entry that throws or rejects`, async () => {
    const chart = new FakeChart();
    chart.host.set([act, () => Promise.reject(value), fullModule('b')]);
    await vi.waitFor(() => expect(chart.errors).toHaveLength(2));
    expect(new Set(chart.errors.map((error) => error.message))).toEqual(
      new Set(['A module could not be loaded: unknown reason']),
    );
    expect(chart.host.failed).toEqual(['module', 'module']);
    expect(labels(chart.host)).toEqual([['b'], ['b']]);
  });
}

test('a module has left before its failure is reported, whatever its cleanup reports', () => {
  const chart = new FakeChart();
  chart.host.set([
    fakeModule('bad', ({ main, reportError }) => {
      main.addLayer(row('bad', { draw: fail }));
      return () => reportError('not saved');
    }),
  ]);
  chart.frame();
  expect(chart.errors.map((error) => error.message)).toEqual(['Module "bad": not saved', 'Module "bad" failed: boom']);
});
