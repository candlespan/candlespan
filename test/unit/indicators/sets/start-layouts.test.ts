// The set for new charts where layouts keep the chart: a new trader gets it, and no layout that somebody already has ever does.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { indicatorSets } from '../../../../src/indicators/sets.ts';
import { layouts } from '../../../../src/layouts.ts';
import { Layouts } from '../../../../src/layouts/store.ts';
import type { LayoutRow } from '../../../../src/layouts/types.ts';
import { browserHere, layoutServer } from '../../../helpers/layouts-here.ts';
import { chartWithSets } from '../../../helpers/sets-chart.ts';
import { rowOf, setNamed, setsServer } from '../../../helpers/sets-server.ts';
import { stubPage } from '../../../helpers/stub-page.ts';

beforeEach(() => {
  vi.useFakeTimers();
  stubPage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

const ORDERS = ['before', 'after', 'late'] as const;
type Order = (typeof ORDERS)[number];
type Settings = Record<string, unknown>;
const layoutWith = (settings: Settings, chart = 'main') =>
  ({
    id: 'swing',
    rev: 1,
    at: 1,
    value: { version: 1, name: 'Swing', charts: { [chart]: { opens: { symbol: 'AAPL', interval: '1D' }, settings } } },
  }) as unknown as LayoutRow;

/** `wait`: milliseconds until the server of the layouts answers. `setsAfter`: the same for the sets. */
function begin(
  order: Order,
  {
    theirs,
    wait = 0,
    setsAfter = 0,
    fails = false,
  }: { theirs?: LayoutRow; wait?: number; setsAfter?: number; fails?: boolean } = {},
) {
  const remote = layoutServer();
  if (theirs) {
    remote.rows.set(theirs.id, theirs);
  }
  remote.on.wait = () =>
    new Promise((resolve, reject) => void setTimeout(() => (fails ? reject(new Error('500')) : resolve(null)), wait));
  const store = new Layouts(
    browserHere().tab(),
    () => {},
    () => 2,
    remote.storage,
  );
  const sets = indicatorSets({
    storage: setsServer(rowOf(1, [setNamed('Morning')], 'mine:Morning'), setsAfter).storage,
  });
  const chart = (name: string) => {
    const keeps = layouts({ store, chart: name, controls: false });
    const own = chartWithSets(
      sets,
      {},
      { before: order === 'before' ? [keeps] : [], after: order === 'after' ? [keeps] : [] },
    );
    // As a page that loads the file of the layouts when the chart is there.
    if (order === 'late') {
      setTimeout(() => own.host.set([...own.all, keeps]), 300);
    }
    return own;
  };
  const stored = (id = store.state.open!) => {
    const value = remote.rows.get(id)?.value as
      | { charts: Record<string, { settings: { indicators?: { active: { id: string }[] } } }> }
      | undefined;
    return (
      value &&
      Object.fromEntries(
        Object.entries(value.charts).map(([name, { settings }]) => [
          name,
          settings.indicators?.active.map(({ id }) => id).join() ?? '',
        ]),
      )
    );
  };
  return { store, remote, chart, stored };
}

describe.each(ORDERS)('with `layouts` %s the indicators', (order) => {
  test('a new trader gets it, and it is in the first layout', async () => {
    for (const waits of [{}, { wait: 200 }, { setsAfter: 200 }, { wait: 500, setsAfter: 700 }]) {
      const { store, chart, stored } = begin(order, waits);
      const own = chart('main');
      await pass(10_000);
      expect([waits, own.chart.errors, own.ids(), own.host.notices, store.state.layouts.length, stored()]).toEqual([
        waits,
        [],
        'ema',
        [],
        1,
        { main: 'ema' },
      ]);
    }
  });

  test('two charts of a new trader both get it, unless the second one comes into the layout that the first one has made', async () => {
    const { store, chart, stored } = begin(order, { wait: 100 });
    const [a, b] = [chart('main'), chart('second')];
    await pass(10_000);
    expect([a.ids(), b.ids(), store.state.layouts.length, stored()]).toEqual(
      order === 'late' ? ['ema', 'sma', 1, { main: 'ema' }] : ['ema', 'ema', 1, { main: 'ema', second: 'ema' }],
    );
  });

  test.each<[string, LayoutRow, string]>([
    [
      'with indicators',
      layoutWith({ indicators: { active: [{ id: 'rsi', key: 'theirs', inputs: { length: 7 } }] } }),
      'rsi',
    ],
    ['where this chart was never changed', layoutWith({}), 'sma'],
    ['without this chart', layoutWith({ indicators: { active: [{ id: 'rsi', key: 'theirs' }] } }, 'other'), 'sma'],
  ])('a layout %s stays as it is, whenever it comes', async (_, theirs, shown) => {
    for (const wait of [0, 500, 1990, 2500, 9000]) {
      for (const setsAfter of [0, 600, 2100]) {
        const { store, remote, chart } = begin(order, { theirs, wait, setsAfter });
        const own = chart('main');
        await pass(20_000);
        expect([wait, setsAfter, own.ids(), store.state.open, own.api.canUndo]).toEqual([
          wait,
          setsAfter,
          shown,
          'swing',
          null,
        ]);
        expect(remote.rows.get('swing')).toEqual(theirs);
        // A line of the meantime goes with the layout.
        expect(own.host.notices).toEqual([]);
      }
    }
  });
});

describe('while nobody knows whether there are layouts', () => {
  test.each([
    ['they need longer than two seconds', { wait: 5000 }],
    ['they cannot be loaded', { fails: true }],
  ])('%s: it does not come, and a line says why', async (_, given) => {
    const { chart, store } = begin('after', given);
    const own = chart('main');
    await pass(2100);
    expect([own.ids(), own.host.notices, store.state.open]).toEqual([
      'sma',
      ['Morning is not on this chart: your layouts have not loaded yet'],
      null,
    ]);
  });

  test('a module that keeps the chart and does not tell counts like that', async () => {
    const theirs = {
      name: 'theirs',
      attach: ({ whole }: { whole: { saving: { watch(listener: () => void): void } } }) => whole.saving.watch(() => {}),
    };
    const own = chartWithSets(
      indicatorSets({ storage: setsServer(rowOf(1, [setNamed('Morning')], 'mine:Morning')).storage }),
      {},
      { after: [theirs as never] },
    );
    await pass(3000);
    expect([own.ids(), own.host.notices.length]).toEqual(['sma', 1]);
  });
});

test('a chart that comes into a layout later is none of a new trader', async () => {
  const { store, chart } = begin('before');
  const first = chart('main');
  await pass(5000);
  const id = store.state.open;
  const second = chart('second');
  await pass(5000);
  expect([first.ids(), second.ids(), store.state.open]).toEqual(['ema', 'sma', id]);
});
