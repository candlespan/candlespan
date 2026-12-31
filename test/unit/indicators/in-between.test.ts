// Code of the page that runs in the middle of ours, and changes the list there.
import { expect, test } from 'vitest';
import {
  sma,
  type ActiveIndicator,
  type AnyIndicator,
  type IndicatorsApi,
  type IndicatorSource,
} from '../../../src/indicators.ts';
import type { ModuleEntry } from '../../../src/module-types.ts';
import { fakeLater } from '../../helpers/fake-later.ts';
import { fakeModule } from '../../helpers/fake-module.ts';
import { FakeSource } from '../../helpers/fake-source.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { count, settled } from '../../helpers/later-values.ts';

const bars = barsOf(count(10, 1));
const UNKNOWN = { id: 'list:unknown', key: 'a', inputs: { magic: 42 } };

function chartWith(
  available: (AnyIndicator | IndicatorSource)[],
  initial: ActiveIndicator[],
  ...before: ModuleEntry[]
) {
  const chart = new IndicatorChart(...before, indicators({ available, initial }));
  const { host } = chart.fake;
  return {
    chart,
    host,
    api: () => host.apis.indicators as unknown as IndicatorsApi,
    stored: () => (host.kept.saved.layout?.indicators as { active: ActiveIndicator[] } | undefined)?.active,
    open: (active: ActiveIndicator[]) => host.kept.replace({ layout: { indicators: { active } } })(),
    labels: () => chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ label }) => label)),
  };
}

test('another module hears of another layout first: it sees that list, and what it removes was in that one', () => {
  let seen: unknown;
  const attach: Parameters<typeof fakeModule>[1] = ({ settings }) => {
    settings.watch(() => {
      if (!(settings.now as { on: boolean }).on) {
        return;
      }
      seen = it.api().active;
      it.api().remove(it.api().active[0]!);
    });
  };
  const first = {
    ...fakeModule('first', attach),
    settings: { on: { default: false, read: (value: unknown) => value === true } },
  };
  const it = chartWith([sma], [{ id: 'sma', key: 'a' }], first);
  it.host.kept.replace({ layout: { first: { on: true }, indicators: { active: [UNKNOWN] } } as never })();
  expect([seen, it.stored()]).toEqual([[UNKNOWN], []]);
});

test('an item of the layout before does nothing to another indicator under its key', () => {
  const { api, open, stored } = chartWith([sma], [{ id: 'sma', key: 'a' }]);
  const [old] = api().active;
  open([UNKNOWN]);
  api().remove(old!);
  expect(() => api().change(old!, { inputs: { length: 5 } })).toThrow('not on the chart any more');
  expect(stored()).toEqual([UNKNOWN]);
});

test('`validate` opens another layout: the change throws, and that layout stays', () => {
  let isArmed = false;
  const careful = { ...sma, validate: () => (isArmed && ((isArmed = false), it.open([UNKNOWN])), null) };
  const it = chartWith([careful], [{ id: 'sma', key: 'a' }]);
  isArmed = true;
  expect(() => it.api().change(it.api().active[0]!, { inputs: { length: 5 } })).toThrow(
    'while its inputs were checked',
  );
  expect(it.stored()).toEqual([UNKNOWN]);
});

test('`validate` adds another one while a layout is opened: the chart has what is stored', () => {
  let isArmed = false;
  const careful = {
    ...sma,
    validate: () => (isArmed && ((isArmed = false), it.api().add({ id: 'sma', inputs: { length: 9 } })), null),
  };
  const it = chartWith([careful], []);
  isArmed = true;
  it.open([{ id: 'sma', key: 'b' }]);
  expect([it.labels(), it.stored()!.length]).toEqual([['SMA 20', 'SMA 9'], 2]);
});

test('another list under the same prefix: what the old one gave does not run on while the new one loads', () => {
  const { study } = fakeLater({ id: 'list:x', pane: 'main' });
  const ready = { status: 'ready' as const, groups: [{ title: { text: 'mine' }, indicators: [study] }] };
  const [first, second] = [new FakeSource(), new FakeSource()];
  first.set(ready);
  const { api, labels, chart } = chartWith([first], [{ id: study.id, key: 'a' }]);
  expect(labels()).toEqual(['Order flow 3']);
  // The same list loads again: nothing is taken off the chart.
  first.set({ status: 'loading', groups: [] });
  expect(labels()).toEqual(['Order flow 3']);
  api().update({ available: [second] });
  expect(labels()).not.toContain('Order flow 3');
  second.set(ready);
  expect([labels(), chart.errors]).toEqual([['Order flow 3'], []]);
});

test('`validate` destroys the chart during update: nothing is watched after that', () => {
  const it = chartWith([sma], [{ id: 'sma' }]);
  const source = new FakeSource();
  it.api().update({ available: [source, { ...sma, validate: () => (it.host.destroy(), null) }] as never });
  expect(source.watchers).toBe(0);
});

test('a study hears of its end and changes the new list: the chart draws what is stored', async () => {
  const { study, calls } = fakeLater({ pane: 'main' });
  const two = (a: number, b: number) => [
    { id: 'flow', key: 'a', inputs: { length: a } },
    { id: 'flow', key: 'b', inputs: { length: b } },
  ];
  const { api, open, stored, labels } = chartWith([study], two(2, 3));
  labels();
  await settled();
  calls[0]!.signal.addEventListener('abort', () => api().change(api().active[1]!, { inputs: { length: 9 } }), {
    once: true,
  });
  open(two(4, 5));
  expect([labels(), stored()!.map(({ inputs }) => inputs!.length)]).toEqual([
    ['Order flow 4', 'Order flow 9'],
    [4, 9],
  ]);
});

test('a list tells of a newer state while it is asked for an older one: the newer one counts', () => {
  const { study } = fakeLater({ id: 'list:x', pane: 'main' });
  const source = new FakeSource();
  const { labels, chart } = chartWith([source], [{ id: study.id, key: 'a' }]);
  const mine = { title: { text: 'mine' }, indicators: [study] };
  const blocked = {
    ...mine,
    indicators: [],
    unfinished: [{ id: study.id, name: 'Blocked', note: { text: 'blocked' } }],
  };
  let state = { ...source.state, status: 'ready' as const, groups: [mine] as typeof source.state.groups };
  let isAsked = false;
  Object.defineProperty(source, 'state', {
    get() {
      const now = state;
      if (!isAsked) {
        isAsked = true;
        state = { ...state, groups: [blocked] };
        source.tell();
      }
      return now;
    },
  });
  source.tell();
  expect([labels(), chart.errors]).toEqual([['Blocked'], []]);
});
