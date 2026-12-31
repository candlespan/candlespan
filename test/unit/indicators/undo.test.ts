import { expect, test, vi } from 'vitest';
import {
  ema,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type IndicatorsApi,
  type IndicatorsOptions,
} from '../../../src/indicators.ts';
import { KeptSettings } from '../../../src/host/kept-settings.ts';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import { readActive, type ListStore } from '../../../src/indicators/stored-list.ts';
import { createUndo } from '../../../src/undo.ts';
import type { Home } from '../../../src/settings-types.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const available = [sma, ema, rsi, macd];
const INITIAL = [{ id: 'sma' }, { id: 'rsi', inputs: { length: 7 } }, { id: 'ema' }];

function chartWith(options: Partial<IndicatorsOptions> = {}) {
  const chart = new IndicatorChart(indicators({ available, initial: INITIAL, ...options }));
  const { kept, apis } = chart.fake.host;
  const api = apis.indicators as IndicatorsApi;
  const stored = (home: 'layout' | 'person') =>
    kept.saved[home]?.indicators?.active as readonly ActiveIndicator[] | undefined;
  return { chart, kept, api, stored, ids: () => api.active.map(({ id }) => id) };
}

test('a removal comes back at its place, with its key and its inputs, and the list of the page is stored then', () => {
  const { api, stored } = chartWith();
  const before = api.active;
  api.remove(before[1]!);
  expect([api.canUndo, api.active.length]).toEqual(['removed', 2]);
  api.undo();
  expect([api.active, api.canUndo]).toEqual([before, null]);
  expect(stored('layout')).toEqual([
    { id: 'sma', key: 'sma~0' },
    { id: 'rsi', key: 'rsi~1', inputs: { length: 7 } },
    { id: 'ema', key: 'ema~2' },
  ]);
  // Nothing brings back an undo.
  api.undo();
  expect(api.active).toEqual(before);
});

test('a list of the person goes back to where it was', () => {
  const { api, kept, stored } = chartWith();
  const active = [
    { id: 'sma', key: 'a' },
    { id: 'ema', key: 'b' },
  ];
  kept.replace({ person: { indicators: { active } } })();
  api.remove(api.active[0]!);
  expect(stored('person')).toEqual([active[1]]);
  api.undo();
  expect([stored('person'), stored('layout')]).toEqual([active, undefined]);
});

test('reset, and back. Of a list that nobody has changed it is nothing', () => {
  const { api, ids, stored } = chartWith();
  api.reset();
  expect(api.canUndo).toBeNull();
  api.add({ id: 'macd' });
  const before = api.active;
  api.reset();
  expect([ids(), stored('layout'), api.canUndo]).toEqual([['sma', 'rsi', 'ema'], undefined, 'reset']);
  api.reset();
  expect(api.canUndo).toBe('reset');
  api.undo();
  expect([api.active, api.canUndo]).toEqual([before, null]);
});

test('the next change ends it, whoever makes it', () => {
  const changes: ((own: ReturnType<typeof chartWith>) => void)[] = [
    ({ api }) => void api.add({ id: 'macd' }),
    ({ api }) => api.change(api.active[0]!, { inputs: { length: 5 } }),
    ({ kept }) => kept.replace({ layout: { indicators: { active: [{ id: 'macd', key: 'm' }] } } })(),
  ];
  for (const change of changes) {
    const own = chartWith();
    own.api.remove(own.api.active[1]!);
    change(own);
    const before = own.api.active;
    expect(own.api.canUndo).toBeNull();
    own.api.undo();
    expect(own.api.active).toEqual(before);
  }
});

test('one that onChange makes ends it too, and `canUndo` is right in there', () => {
  const seen: unknown[] = [];
  const own = chartWith({
    onChange: (active) => {
      seen.push(own.api.canUndo);
      if (active.length === 2) {
        own.api.add({ id: 'macd' });
      }
    },
  });
  own.api.remove(own.api.active[1]!);
  expect(seen).toEqual(['removed', null]);
  expect([own.api.canUndo, own.ids()]).toEqual([null, ['sma', 'ema', 'macd']]);
});

test('what is no change does not end it', () => {
  const { api, ids } = chartWith({ initial: [...INITIAL, { id: 'vwap' }] });
  api.remove(api.active[1]!);
  api.update({ available: [...available, { ...sma, id: 'vwap' }] as never });
  api.change(api.active[0]!, { inputs: { length: 20 } });
  expect(api.canUndo).toBe('removed');
  api.undo();
  expect(ids()).toEqual(['sma', 'rsi', 'ema', 'vwap']);
});

test('an entry that waits comes back unchanged', () => {
  const { api, stored } = chartWith({ initial: [{ id: 'vwap', inputs: { a: 1 }, more: 5 } as ActiveIndicator] });
  api.remove(api.active[0]!);
  api.undo();
  expect(stored('layout')).toEqual([{ id: 'vwap', key: 'vwap~0', inputs: { a: 1 }, more: 5 }]);
});

test('what comes back is calculated as before, whatever `available` has by now', () => {
  const { api, chart } = chartWith({ initial: [{ id: 'sma' }] });
  const row = () => chart.frame({ bars: barsOf([1, 2]) })[0]!.layers[0]!.row!.label;
  api.update({
    available: [
      { ...sma, name: 'Other', inputs: { ...sma.inputs, length: { ...sma.inputs.length, default: 10 } } },
    ] as never,
  });
  api.remove(api.active[0]!);
  api.undo();
  expect(row()).toBe('SMA 20');
  api.remove(api.active[0]!);
  api.update({ available: [rsi] as never });
  api.undo();
  expect(row()).toBe('SMA 20');
});

test('another layout ends it, also when its list is the same as the one after the removal', () => {
  const onChange = vi.fn<() => void>();
  const { api, kept } = chartWith({ initial: [], onChange });
  kept.replace({ layout: { indicators: { active: [{ id: 'sma', key: 'a' }] } } })();
  api.remove(api.active[0]!);
  expect([api.canUndo, onChange.mock.calls.length]).toEqual(['removed', 2]);
  kept.replace({})();
  // The page has this list already.
  expect([api.canUndo, onChange.mock.calls.length]).toEqual([null, 2]);
});

test('another layout with the same empty list ends it, or the undo would put an indicator of the old one into it', () => {
  const onChange = vi.fn<() => void>();
  const { api, kept } = chartWith({ initial: [{ id: 'rsi' }], onChange });
  kept.replace({ layout: { indicators: { active: [{ id: 'sma', key: 'a' }] } } })();
  api.remove(api.active[0]!);
  expect([api.canUndo, onChange.mock.calls.length]).toEqual(['removed', 2]);
  const next = { layout: { indicators: { active: [] }, volume: { height: 0.4 } } };
  kept.replace(next)();
  api.undo();
  expect([api.canUndo, onChange.mock.calls.length, kept.saved]).toEqual([null, 2, next]);
});

test('an undo out of a module that hears of the next layout first does nothing to it', () => {
  const kept = new KeptSettings({ layout: { indicators: { active: [{ id: 'sma', key: 'a' }] } } });
  const none = () => {};
  const first = kept.open('first', { on: { default: false, read: (value: unknown) => value } }, none);
  const settings = kept.open('indicators', { active: { default: [], read: readActive } }, none);
  const store = {
    get now() {
      return settings.store.current.now.active as ListStore['now'];
    },
    get opened() {
      return settings.store.current.opened;
    },
    get from() {
      return settings.store.current.from.active!;
    },
    set: (active: unknown, home?: Home) => settings.set({ active }, home),
  };
  const list = new ActiveList([sma], store);
  list.show();
  const undo = createUndo(list, store);
  settings.store.watch(() => list.show());
  undo.remove('a');
  expect(undo.last).toMatchObject({ is: 'removed' });
  first.store.watch(() => undo.undo());
  const next = { layout: { first: { on: true }, indicators: { active: [{ id: 'sma', key: 'b' }] } } };
  kept.replace(next)();
  expect([kept.saved, undo.last]).toEqual([next, null]);
});

test('a reset to a list that looks the same can be taken back', () => {
  const { api, stored } = chartWith({ initial: [] });
  api.add({ id: 'sma' });
  api.remove(api.active[0]!);
  api.reset();
  expect([api.canUndo, stored('layout')]).toEqual(['reset', undefined]);
  api.undo();
  expect(stored('layout')).toEqual([]);
});
