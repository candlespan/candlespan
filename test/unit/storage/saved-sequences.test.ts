// The sequences that would lose what a trader has set: two tabs, several charts, a full disk, another user.
import { describe, expect, test } from 'vitest';
import { indicators, macd, rsi, sma, ema, type ActiveIndicator, type Available } from '../../../src/indicators.ts';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import type { KeyedIndicator } from '../../../src/indicators/stored-list.ts';
import { createUndo } from '../../../src/undo.ts';
import { chartSettings } from '../../../src/menus/chart-settings.ts';
import type { Home } from '../../../src/module-types.ts';
import { savedIn, type SavedHere } from '../../../src/storage/saved.ts';
import { volume } from '../../../src/volume.ts';
import { numbers } from '../../helpers/numbers.ts';
import { savingChart } from '../../helpers/saving-chart.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';

const available = [sma, ema, rsi, macd];
const PAGE = [{ id: 'sma' }, { id: 'rsi' }];

/** A chart with real modules, what a trader does in it, and what counts there. */
function chartOf(
  mine: { readonly saved?: unknown; readonly save: SavedHere['save'] },
  initial: ActiveIndicator[] = [],
) {
  const chart = savingChart({
    saved: mine.saved,
    onSave: (now, before) => mine.save(now, before),
    modules: [volume(), indicators<Available>({ available, initial, controls: false }), chartSettings()],
  });
  const own = chart.settings('indicators');
  const { store } = own;
  const lists = {
    get now() {
      return store.current.now.active as readonly KeyedIndicator[];
    },
    get from() {
      return store.current.from.active!;
    },
    get opened() {
      return store.current.opened;
    },
    set: (active?: readonly KeyedIndicator[], home?: Home) => own.set({ active }, home),
  };
  const list = new ActiveList(available, lists);
  list.show();
  const undo = createUndo(list, lists);
  store.watch(() => list.show());
  const keyOf = (id: string) => list.entries.find(({ entry }) => entry.id === id)!.key;
  return {
    chart,
    list,
    undo,
    set: (values: { height?: number | undefined; opacity?: number }) => chart.settings('volume').set(values),
    setGrid: (grid: boolean) => chart.settings('chartSettings').set({ grid }),
    remove: (id: string) => undo.remove(keyOf(id)),
    change: (id: string, length: number) => list.change(keyOf(id), { length }),
    ids: () => lists.now.map(({ id }) => id),
    height: () => chart.settings('volume').store.current.now.height,
    grid: () => chart.settings('chartSettings').store.current.now.grid,
  };
}

/** One browser. Each tab has its own place and shares everything else. */
function browser() {
  const local = memoryStorage();
  const tab = (user = 'ann', chart = 'main') => {
    const session = memoryStorage();
    return savedIn(user, chart, { local: () => local, session: () => session });
  };
  const stored = (user = 'ann', chart = 'main') => {
    const { layout = {}, person = {} } = tab(user, chart).saved as Record<
      'layout' | 'person',
      Record<string, Record<string, unknown>>
    >;
    const active = layout.indicators?.active as KeyedIndicator[] | undefined;
    return { ids: active?.map(({ id }) => id), active, volume: layout.volume, grid: person.chartSettings?.grid };
  };
  return { local, tab, stored };
}

test('React reads mine.saved between two saves', () => {
  const { tab, stored } = browser();
  const mine = tab();
  const [a, b] = [chartOf(mine), chartOf(tab())];
  a.list.add('rsi');
  b.set({ height: 0.4 });
  for (let i = 0; i < 3; i++) {
    void mine.saved;
  }
  a.list.add('sma');
  expect(stored()).toMatchObject({ ids: ['rsi', 'sma'], volume: { height: 0.4 } });
});

test('a chart comes back in the same page', () => {
  const { tab, stored } = browser();
  const mine = tab();
  const first = chartOf(mine);
  first.list.add('rsi');
  first.chart.destroy();
  chartOf(tab()).set({ height: 0.4 });
  const second = chartOf(mine);
  expect(second.height()).toBe(0.4);
  second.setGrid(false);
  expect(stored()).toMatchObject({ ids: ['rsi'], volume: { height: 0.4 }, grid: false });
});

describe('a tab removes an indicator that the page gave', () => {
  const twoTabs = () => {
    const { tab, stored } = browser();
    return { tab, stored, a: chartOf(tab(), PAGE), b: chartOf(tab(), PAGE) };
  };

  test('and the other one adds, in both orders', () => {
    for (const isFirst of [true, false]) {
      const { tab, stored, a, b } = twoTabs();
      const steps = [() => a.remove('rsi'), () => void b.list.add('macd')];
      for (const step of isFirst ? steps : steps.reverse()) {
        step();
      }
      expect(stored().ids).toEqual(['sma', 'macd']);
      expect(chartOf(tab(), PAGE).ids()).toEqual(['sma', 'macd']);
    }
  });

  test('a change of it counts more than the removal, in both orders', () => {
    for (const isFirst of [true, false]) {
      const { stored, a, b } = twoTabs();
      const steps = [() => a.remove('rsi'), () => b.change('rsi', 7)];
      for (const step of isFirst ? steps : steps.reverse()) {
        step();
      }
      expect([...stored().ids!].sort()).toEqual(['rsi', 'sma']);
      expect(stored().active!.find(({ id }) => id === 'rsi')!.inputs!.length).toBe(7);
    }
  });

  test('the page has another default at the time of the add', () => {
    const { tab, stored, a } = twoTabs();
    a.remove('rsi');
    chartOf(tab(), [{ id: 'ema' }]).list.add('macd');
    expect(stored().ids).toEqual(['sma', 'macd']);
  });

  test('all of them removed', () => {
    const { stored, a, b } = twoTabs();
    for (const { id } of PAGE) {
      a.remove(id);
    }
    b.list.add('macd');
    expect(stored().ids).toEqual(['macd']);
  });

  test('removed, the other tab adds, taken back', () => {
    const { stored, a, b } = twoTabs();
    a.remove('rsi');
    b.list.add('macd');
    a.undo.undo();
    expect(stored().ids).toEqual(['sma', 'macd', 'rsi']);
  });
});

describe('the user changes', () => {
  test('a chart for each: nothing goes over', () => {
    const { local, tab, stored } = browser();
    const first = chartOf(tab('u1'));
    first.list.add('rsi');
    first.chart.destroy();
    const text = local.getItem('candlespan/u1/chart/main');
    chartOf(tab('u2')).set({ height: 0.4 });
    expect(stored('u2')).toMatchObject({ ids: undefined, volume: { height: 0.4 } });
    expect(local.getItem('candlespan/u1/chart/main')).toBe(text);
  });

  test('without a new chart: only what is set from then on goes to the next one', () => {
    const { tab, stored } = browser();
    let mine = tab('u1');
    const { list, set } = chartOf({ save: (now, before) => mine.save(now, before) });
    list.add('rsi');
    mine = tab('u2');
    set({ height: 0.4 });
    expect(stored('u2')).toMatchObject({ ids: undefined, volume: { height: 0.4 } });
  });
});

test('a save that failed, and then one that works: both changes are stored', () => {
  for (const next of ['a change', 'destroy']) {
    const { local, tab, stored } = browser();
    const { chart, list, set } = chartOf(tab());
    local.room = 0;
    list.add('rsi');
    expect([chart.errors.map(({ code }) => code), stored().ids]).toEqual([['save-failed'], undefined]);
    local.room = Infinity;
    if (next === 'destroy') {
      chart.destroy();
    } else {
      set({ height: 0.4 });
    }
    expect(stored()).toMatchObject({ ids: ['rsi'], volume: next === 'destroy' ? undefined : { height: 0.4 } });
  }
});

test('"Default" in one tab, a change in the other one', () => {
  const { tab, stored } = browser();
  chartOf(tab()).set({ height: 0.4 });
  const [a, b] = [chartOf(tab()), chartOf(tab())];
  a.set({ height: undefined });
  b.set({ opacity: 1 });
  expect(stored().volume).toEqual({ opacity: 1 });
});

test('several charts of a page: each has its own list, all have the grid', () => {
  const { tab, stored } = browser();
  const [c0, c1] = [chartOf(tab('ann', 'c0')), chartOf(tab('ann', 'c1'))];
  c0.setGrid(false);
  c0.list.add('rsi');
  c1.set({ height: 0.4 });
  expect(stored('ann', 'c0')).toMatchObject({ ids: ['rsi'], volume: undefined, grid: false });
  // The second one has not taken the grid back.
  expect(stored('ann', 'c1')).toMatchObject({ ids: undefined, volume: { height: 0.4 }, grid: false });
  expect(chartOf(tab('ann', 'c2')).grid()).toBe(false);
});

test('2,000 random days of two tabs with three charts each, which are closed and opened again', () => {
  const names = ['c0', 'c1', 'c2'];
  for (let day = 1; day <= 2000; day++) {
    const pick = numbers(day);
    const { tab, stored } = browser();
    // The last real change of each value, and each entry as the changes have left it.
    const wanted = names.map(() => ({
      volume: {} as Record<string, unknown>,
      entries: new Map<string, unknown>(PAGE.map(({ id }, i) => [`${id}~${i}`, { id, key: `${id}~${i}` }])),
    }));
    let grid: unknown;
    const open = (at: number) => chartOf(tab('ann', names[at]!), PAGE);
    const charts = [0, 1].map(() => names.map((_, at) => open(at)));
    const seen = ({ chart, list }: ReturnType<typeof chartOf>) => {
      const { layout, person } = chart.saved as {
        [Home in 'layout' | 'person']?: Record<string, Record<string, unknown>>;
      };
      const { height, opacity } = layout?.volume ?? {};
      return { height, opacity, grid: person?.chartSettings?.grid, entries: list.entries.map(({ entry }) => entry) };
    };
    for (let step = 0; step < 12; step++) {
      const [tabAt, at] = [pick(0, 1), pick(0, 2)];
      const chart = charts[tabAt]![at]!;
      const own = wanted[at]!;
      const before = seen(chart);
      const { entries } = chart.list;
      const some = entries[pick(0, Math.max(0, entries.length - 1))];
      const steps = [
        () => chart.set({ height: pick(2, 6) / 10 }),
        () => chart.set({ opacity: pick(2, 6) / 10 }),
        () => chart.setGrid(pick(0, 1) === 1),
        () => void chart.list.add(['sma', 'rsi', 'macd'][pick(0, 2)]!),
        () =>
          some && chart.list.change(some.key, some.entry.id === 'macd' ? { fast: pick(5, 9) } : { length: pick(5, 9) }),
        () => some && chart.list.remove(some.key),
        () => {
          chart.chart.destroy();
          charts[tabAt]![at] = open(at);
        },
      ];
      const chosen = pick(0, steps.length - 1);
      steps[chosen]!();
      if (chosen === steps.length - 1) {
        continue;
      }
      const after = seen(chart);
      for (const name of ['height', 'opacity'] as const) {
        if (after[name] !== before[name]) {
          own.volume[name] = after[name];
        }
      }
      if (after.grid !== before.grid) {
        grid = after.grid;
      }
      const text = (value: unknown) => JSON.stringify(value);
      for (const entry of after.entries) {
        if (!before.entries.some((each) => text(each) === text(entry))) {
          own.entries.set(entry.key, entry);
        }
      }
      for (const entry of before.entries) {
        const isGone = !after.entries.some(({ key }) => key === entry.key);
        // One that the other tab has changed since then stays.
        if (isGone && text(own.entries.get(entry.key)) === text(entry)) {
          own.entries.delete(entry.key);
        }
      }
    }
    names.forEach((name, at) => {
      const { volume = {}, active, grid: storedGrid } = stored('ann', name);
      const own = wanted[at]!;
      const list = active && Object.fromEntries(active.map((entry) => [entry.key, entry]));
      expect({ day, name, volume, grid: storedGrid, list: list ?? Object.fromEntries(own.entries) }).toEqual({
        day,
        name,
        volume: own.volume,
        grid,
        list: Object.fromEntries(own.entries),
      });
    });
  }
});
