// Indicators that a customer does not have: shown, but locked.
import { describe, expect, test, vi } from 'vitest';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import { defineIndicator, ema, rsi, sma, type IndicatorsApi, type IndicatorsOptions } from '../../../src/indicators.ts';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const trend = defineIndicator({ ...rsi, id: 'acme/trend', name: 'Trend strength' });
const available = [sma, ema, trend];
const denied = { 'acme/trend': 'Not for your account' };
const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i)));

function chartWith(options: Partial<IndicatorsOptions> = {}, ...before: ReturnType<typeof language>[]) {
  const chart = new IndicatorChart(...before, indicators({ available, ...options }));
  const rows = () => chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ row }) => row!));
  return {
    chart,
    api: chart.fake.host.apis.indicators as IndicatorsApi,
    rows,
    labels: () => rows().map(({ label }) => label),
  };
}

describe('denied', () => {
  test('nobody can add one, also not the page', () => {
    const { api, chart } = chartWith({ denied });
    expect(() => api.add({ id: 'acme/trend' })).toThrow(
      new RangeError('Indicator "acme/trend" is denied: Not for your account'),
    );
    expect([api.active, chart.errors]).toEqual([[], []]);
  });

  test('one that is there keeps its place: its row has the name and the reason, and no pane is left', () => {
    const { chart, rows, labels, api } = chartWith({
      initial: [{ id: 'acme/trend', inputs: { length: 7 } }, { id: 'sma' }],
      denied,
    });
    expect(labels()).toEqual(['Trend strength', 'SMA 20']);
    expect(rows()[0]).toMatchObject({
      note: { text: 'Not for your account', kind: 'quiet' },
      values: [],
      always: true,
    });
    expect(rows()[0]!.actions!.map(({ icon }) => icon)).toEqual(['remove']);
    expect([chart.fake.host.panes.length, chart.errors, api.active[0]!.inputs]).toEqual([1, [], { length: 7 }]);
  });

  test('changes at once, both ways, and the list and its inputs stay', () => {
    const { chart, api, labels } = chartWith({ initial: [{ id: 'acme/trend', inputs: { length: 7 } }] });
    const before = api.active;
    expect(labels()).toEqual(['Trend strength 7']);
    api.update({ denied });
    expect(labels()).toEqual(['Trend strength']);
    api.update({ available: [...available] });
    expect(labels()).toEqual(['Trend strength']);
    api.update({ denied: undefined });
    expect([labels(), api.active, chart.errors]).toEqual([['Trend strength 7'], before, []]);
  });

  test('the reason goes through the language', () => {
    const own = language({ ...pl, texts: { ...pl.texts, 'Not for your account': 'Nie na tym koncie' } });
    expect(chartWith({ initial: [{ id: 'acme/trend' }], denied }, own).rows()[0]!.note!.text).toBe('Nie na tym koncie');
  });

  test('an id that nothing has, a reason that is none and a wrong onDenied throw, and nothing changes', () => {
    const { api, labels } = chartWith({ initial: [{ id: 'acme/trend' }], denied });
    for (const [wrong, message] of [
      [{ denied: { 'acme/trnd': 'Not for your account' } }, 'indicators: "denied" has the unknown id "acme/trnd"'],
      [{ denied: { sma: '' } }, 'indicators: "denied" needs a reason for "sma"'],
      [{ denied: { sma: true } }, 'indicators: "denied" needs a reason for "sma"'],
      [{ denied: null }, 'indicators: "denied" must be an object with a reason for each id'],
      [{ onDenied: 'x' }, 'indicators: "onDenied" must be a function, got string'],
    ] as const) {
      expect(() => api.update(wrong as never), message).toThrow(message);
    }
    expect(labels()).toEqual(['Trend strength']);
    api.update({ denied: { 'acme/trend': undefined } });
    expect(labels()).toEqual(['Trend strength 14']);
  });
});

test('a list from elsewhere keeps the name of one that is denied while its list is on its way', () => {
  const own = vi.fn();
  const store = { now: [{ id: 'list:a', key: 'k', name: 'Mine' }], from: 'layout', opened: 0, set() {} } as const;
  const list = new ActiveList(
    available,
    store,
    own,
    { find: () => ({ is: 'loading', source: {} as never }) },
    { 'list:a': 'Not for your account' },
  );
  list.show();
  expect(list.entries).toMatchObject([{ name: 'Mine', why: 'denied', says: { text: 'Not for your account' } }]);
  expect(own).not.toHaveBeenCalled();
});
