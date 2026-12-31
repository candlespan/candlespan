import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ModuleChart } from '../../../src/module-types.ts';
import { element, FakeChart, fakeModule, fullModule, labels, row, themeOf } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());
afterEach(() => void vi.useRealTimers());
/** For the tests in which something has to be in the console. */
const logged = () => log.mock.calls.splice(0);

// Code of modules and of the page runs inside almost every call. The newest list has to win, everything has to be
// cleaned up once, and nothing may run forever.

const fail = (): never => {
  throw new Error('boom');
};

test('a module that calls update during attach, watch or cleanup', () => {
  const symbols: Record<string, (own: ModuleChart) => void | (() => void)> = {
    attach: ({ update }) => update({ symbol: 'NEW' }),
    watch: ({ update, watch }) => watch(({ symbol }) => symbol === 'AAPL' && update({ symbol: 'NEW' })),
    cleanup:
      ({ update }) =>
      () =>
        update({ symbol: 'NEW' }),
  };
  for (const attach of Object.values(symbols)) {
    const chart = new FakeChart();
    const heard: string[] = [];
    const listener = fakeModule('listener', ({ watch }) => watch(({ symbol }) => heard.push(symbol)));
    const module = fakeModule('a', attach);
    chart.host.set([listener, module]);
    chart.host.set([listener]);
    expect(chart.state.current.symbol).toBe('NEW');
    expect(heard).toEqual(['AAPL', 'NEW']);
    expect(chart.host.failed).toEqual([]);
  }
});

test('a watcher that changes the state in its first call hears of it after that call', () => {
  const chart = new FakeChart();
  const seen: string[] = [];
  chart.host.set([
    fakeModule('a', ({ update, watch }) => {
      watch(({ symbol }) => {
        if (symbol === 'AAPL') {
          update({ symbol: 'NEW' });
        }
        seen.push(symbol);
      });
      seen.push('attached');
    }),
  ]);
  expect(seen).toEqual(['AAPL', 'NEW', 'attached']);
});

test('two modules that keep changing the state back do not freeze the page', () => {
  const chart = new FakeChart();
  const wants = (wanted: string) =>
    fakeModule(wanted, ({ update, watch }) => watch(({ symbol }) => symbol !== wanted && update({ symbol: wanted })));
  chart.host.set([wants('ONE'), wants('TWO')]);
  const disagreement = [[expect.stringContaining('keep changing the state')]];
  expect(logged()).toEqual(disagreement);
  // The page still learns which symbol the chart shows.
  let ticket = '';
  chart.state.watch(({ symbol }) => (ticket = symbol));
  chart.update({ symbol: 'THREE' });
  expect(ticket).toBe(chart.state.current.symbol);
  expect(logged()).toEqual(disagreement);
});

/** Every moment in which a host runs foreign code. `act` is what that code does, once. */
const moments: [string, (chart: FakeChart, act: () => void) => void][] = [
  ['attach', ({ host }, act) => host.set([...base, fakeModule('x', act)])],
  [
    'the first call of a watcher',
    ({ host }, act) => host.set([...base, fakeModule('x', ({ watch }) => watch(once(act)))]),
  ],
  [
    'a later call of a watcher',
    (chart, act) => {
      chart.host.set([...base, fakeModule('x', ({ watch }) => watch(({ symbol }) => symbol === 'MSFT' && act()))]);
      chart.update({ symbol: 'MSFT' });
    },
  ],
  [
    'cleanup after set',
    ({ host }, act) => {
      host.set([...base, fakeModule('x', () => act)]);
      host.set(base);
    },
  ],
  [
    'cleanup after a failure',
    (chart, act) => {
      chart.host.set([
        ...base,
        fakeModule('x', ({ main }) => {
          main.addLayer(row('x', { draw: fail }));
          return act;
        }),
      ]);
      chart.frame();
    },
  ],
  [
    'draw',
    (chart, act) => {
      chart.host.set([...base, fakeModule('x', ({ main }) => void main.addLayer(row('x', { draw: once(act) })))]);
      chart.frame();
    },
  ],
  [
    'run',
    ({ host }, act) => {
      const actions = [{ icon: 'settings' as const, label: 'x', run: act }];
      const legend = () => ({ label: 'x', values: [], actions });
      host.set([...base, fakeModule('x', ({ main }) => void main.addLayer(row('x', { legend })))]);
      host.panes[0]!.layers.at(-1)!.legend!(0)!.actions![0]!.run(element('button'));
    },
  ],
  [
    'modulesChanged',
    (chart, act) => {
      chart.on.modulesChanged = once(act);
      chart.host.set([...base, fakeModule('x')]);
    },
  ],
  [
    'onError',
    (chart, act) => {
      chart.on.report = once(act);
      chart.host.set([...base, fakeModule('x', fail)]);
    },
  ],
  ['the function of a lazy entry', ({ host }, act) => host.set([...base, () => (act(), new Promise(() => {}))])],
];

function once(act: () => void): () => void {
  let done = false;
  return () => {
    if (done) {
      return;
    }
    done = true;
    act();
  };
}

let base: ReturnType<typeof fullModule>[] = [];
beforeEach(() => void (base = [fullModule('a'), fullModule('b')]));

for (const [moment, run] of moments) {
  test(`set called from ${moment}: the newest list wins`, () => {
    const chart = new FakeChart();
    const c = fullModule('c');
    run(chart, () => chart.host.set([c, base[0]!]));
    expect(labels(chart.host)).toEqual([['c', 'a'], ['c'], ['a']]);
    expect([...base, c].map((each) => each.charts.length)).toEqual([1, 1, 1]);
    expect([...base, c].map((each) => each.cleanup.mock.calls.length)).toEqual([0, 1, 0]);
    expect(chart.host.failed).toEqual([]);
  });

  test(`destroy called from ${moment}: everything is cleaned up once, and nothing is reported afterwards`, () => {
    const chart = new FakeChart();
    let reported = 0;
    let changes = 0;
    run(chart, () => {
      chart.host.destroy();
      reported = chart.errors.length;
      changes = chart.changes;
    });
    expect(base.map((each) => each.cleanup.mock.calls.length)).toEqual([1, 1]);
    expect(chart.host).toMatchObject({ panes: [{ layers: [] }], elements: { top: [], side: [] }, failed: [] });
    expect(chart).toMatchObject({ changes, errors: { length: reported } });
    const late = moment === 'cleanup after a failure' ? [[{ message: 'Module "x" failed: boom' }]] : [];
    expect(logged()).toMatchObject(late);
  });
}

test('a module that leaves while it attaches: what it adds afterwards does not count, and its cleanup runs', () => {
  const chart = new FakeChart();
  const heard = vi.fn();
  const a = fakeModule('a', (own) => {
    chart.host.set([]);
    own.main.addLayer(row('a'));
    own.addPane();
    own.setTheme(themeOf('a'));
    own.watch(heard);
  });
  chart.host.set([a]);
  expect(chart.host).toMatchObject({ panes: [{ layers: [] }], theme: undefined });
  expect(heard).not.toHaveBeenCalled();
  expect(a.cleanup).toHaveBeenCalledTimes(1);
});

test('a watcher that fails in its first call is not called again, not even for a change it made itself', () => {
  const chart = new FakeChart();
  const listener = vi.fn(() => {
    chart.update({ symbol: 'NEW' });
    fail();
  });
  chart.host.set([fakeModule('a', ({ watch }) => watch(listener))]);
  expect(chart.watchers).toBe(0);
  chart.update({ symbol: 'MSFT' });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(chart.errors).toHaveLength(1);
});

test('a cleanup can change nothing of the chart but its state', () => {
  const chart = new FakeChart();
  const heard = vi.fn();
  const a = fakeModule('a', (own) => () => {
    own.main.addLayer(row('late'));
    own.addPane();
    own.watch(heard);
    own.setTheme(themeOf('late'));
    own.reportError('still saving');
  });
  chart.host.set([a, fullModule('b')]);
  chart.host.set([]);
  expect(chart.host).toMatchObject({ panes: [{ layers: [] }], theme: undefined });
  expect(heard).not.toHaveBeenCalled();
  expect(chart.errors).toMatchObject([{ message: 'Module "a": still saving' }]);
});

test('the frame that is being drawn does not call what was taken back meanwhile', () => {
  const chart = new FakeChart();
  const drawn: string[] = [];
  const layer = (name: string, act = () => {}) =>
    row(name, {
      draw() {
        drawn.push(name);
        act();
      },
    });
  const b = fakeModule('b', ({ main, addPane }) => {
    main.addLayer(layer('b'));
    addPane({ format: fail }).addLayer(layer('b pane'));
  });
  const a = fakeModule('a', ({ main, addPane }) => {
    const pane = addPane({ format: fail });
    pane.addLayer(layer('own pane'));
    main.addLayer(
      layer('a', () => {
        removeOwn();
        pane.remove();
        chart.host.set([a]);
      }),
    );
    const removeOwn = main.addLayer(layer('own'));
  });
  chart.host.set([a, b]);
  const { panes } = chart.host;
  panes.forEach(({ layers }) => layers.forEach((each) => each.draw({} as never, {} as never)));
  expect(drawn).toEqual(['a']);
  expect(panes.map(({ format }) => format?.(1))).toEqual([undefined, '', '']);
  expect(chart.host.failed).toEqual([]);
});

test('a cleanup that destroys the host runs once, after set and after a failure', () => {
  const ways: [(chart: FakeChart) => void, unknown[]][] = [
    [(chart) => chart.host.set([]), []],
    [(chart) => chart.frame(), [[{ message: 'Module "a" failed: boom' }]]],
  ];
  for (const [leave, late] of ways) {
    const chart = new FakeChart();
    const a = fakeModule('a', ({ main }) => {
      main.addLayer(row('a', { draw: fail }));
      return () => chart.host.destroy();
    });
    chart.host.set([a]);
    leave(chart);
    expect(a.cleanup).toHaveBeenCalledTimes(1);
    expect(logged()).toMatchObject(late);
  }
});

test('a button of a module that left does nothing', () => {
  const chart = new FakeChart();
  const run = vi.fn();
  const legend = () => ({ label: 'a', values: [], actions: [{ icon: 'remove' as const, label: 'Remove', run }] });
  chart.host.set([fakeModule('a', ({ main }) => void main.addLayer(row('a', { legend })))]);
  const [button] = chart.host.panes[0]!.layers[0]!.legend!(0)!.actions!;
  button!.run(element('button'));
  chart.host.set([]);
  button!.run(element('button'));
  expect(run).toHaveBeenCalledTimes(1);
});

test('a failure during the attach of another module takes out only the one that failed', () => {
  const chart = new FakeChart();
  const bad = fakeModule('bad', ({ watch }) => watch(({ symbol }) => symbol === 'MSFT' && fail()));
  const b = fakeModule('b', ({ update, main }) => {
    update({ symbol: 'MSFT' });
    main.addLayer(row('b'));
  });
  chart.host.set([bad, b]);
  expect(chart.host.failed).toEqual(['bad']);
  expect(labels(chart.host)).toEqual([['b']]);
  expect(chart.errors).toHaveLength(1);
});

test('errors are reported when the list is complete', () => {
  const chart = new FakeChart();
  const seen: unknown[] = [];
  chart.on.report = () => seen.push(labels(chart.host));
  chart.host.set([fakeModule('x', fail), fakeModule('y', ({ reportError }) => reportError('y')), fullModule('a')]);
  expect(seen).toEqual([
    [['a'], ['a']],
    [['a'], ['a']],
  ]);
});

// With several bad ones every answer makes more errors than it takes away.
for (const bad of [['bad'], ['bad', 'worse', 'worst']]) {
  test(`a page that answers every failure with a new list that fails again gets errors in many tasks, not a frozen tab, and the good modules stay, ${bad.length} bad`, () => {
    vi.useFakeTimers();
    const chart = new FakeChart();
    let lists = 0;
    const create = () => (lists++, [fullModule('a'), ...bad.map((name) => fakeModule(name, fail)), fullModule('b')]);
    const expectOthers = () => {
      expect(chart.host.failed).toEqual(bad);
      expect(labels(chart.host)).toEqual([['a', 'b'], ['a'], ['b']]);
    };
    chart.on.report = () => chart.host.set(create());
    chart.host.set(create());
    expect(lists).toBeLessThan(30);
    for (let task = 0; task < 20; task++) {
      const before = lists;
      expectOthers();
      // What else happens meanwhile does not start a second row of tasks.
      if (task < 5) {
        chart.host.set(create());
      }
      vi.advanceTimersToNextTimer();
      expect(lists).toBeGreaterThan(before);
      expect(vi.getTimerCount()).toBe(1);
      expect(lists - before).toBeLessThan(60);
    }
    // The page has had enough.
    chart.on.report = () => {};
    vi.runAllTimers();
    expectOthers();
    expect(chart.errors).toHaveLength(lists * bad.length);
  });
}

test('an error that comes while the page hears of another one is told after that, in order', () => {
  const chart = new FakeChart();
  const told: string[] = [];
  chart.on.report = ({ module }) => {
    told.push(`${module} starts`);
    if (module === 'a') {
      chart.host.set([fakeModule('c', fail)]);
    }
    told.push(`${module} ends`);
  };
  chart.host.set([fakeModule('a', fail), fakeModule('b', fail)]);
  expect(told).toEqual(['a', 'b', 'c'].flatMap((name) => [`${name} starts`, `${name} ends`]));
});

test('a module that reports without end while the timers sleep, as in a hidden tab: the newest errors are dropped', () => {
  vi.useFakeTimers();
  const chart = new FakeChart();
  const noisy = fakeModule('noisy');
  chart.host.set([noisy]);
  const report = (from: number, count: number) => {
    for (let i = from; i < from + count; i++) {
      noisy.charts[0]!.reportError(i);
    }
  };
  report(0, 500);
  vi.runAllTimers();
  const causes = () => chart.errors.splice(0).map(({ cause }) => cause);
  // The first 20 at once, and what waited.
  expect(causes()).toEqual(Array.from({ length: 120 }, (_, i) => i));
  report(500, 30);
  vi.runAllTimers();
  expect(causes()).toEqual(Array.from({ length: 30 }, (_, i) => 500 + i));
});

test('an error that waits for a later task is told before the next one, and only logged after the end', () => {
  vi.useFakeTimers();
  const chart = new FakeChart();
  chart.on.report = () => chart.host.set([fakeModule('bad', fail)]);
  chart.host.set([fakeModule('bad', fail)]);
  const told = chart.errors.length;
  chart.on.report = () => {};
  const good = fakeModule('good');
  chart.host.set([good]);
  good.charts[0]!.reportError('offline');
  vi.runAllTimers();
  expect(chart.errors.slice(told).map(({ message }) => message)).toEqual([
    'Module "bad" failed: boom',
    'Module "good": offline',
  ]);

  chart.on.report = () => chart.host.set([fakeModule('bad', fail)]);
  chart.host.set([fakeModule('bad', fail)]);
  const end = chart.errors.length;
  chart.host.destroy();
  vi.runAllTimers();
  expect(chart.errors).toHaveLength(end);
  expect(logged()).toMatchObject([[{ message: 'Module "bad" failed: boom' }]]);
});
