import { expect, test } from 'vitest';
import type { InputDefinitions } from '../../../src/definition.ts';
import type { IndicatorsApi, IndicatorSource, LaterIndicator, PartsInChart } from '../../../src/indicators.ts';
import type { Owner } from '../../../src/module-types.ts';
import { IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

/** A list with one study in it, and the parts that it has in each chart. */
function sourceOf(prefix: string, inputs: InputDefinitions = {}) {
  const parts = new Map<Owner, PartsInChart>();
  const study: LaterIndicator = {
    id: `${prefix}a`,
    name: 'A',
    pane: 'main' as const,
    inputs,
    plots: { value: { type: 'columns' as const } },
    run: () => new Promise<never>(() => {}),
  };
  const source: IndicatorSource = {
    prefix,
    state: { status: 'ready', missing: { text: 'gone' }, groups: [{ title: { text: 'Mine' }, indicators: [study] }] },
    watch: () => () => {},
    reload() {},
    inChart(chart) {
      if (!parts.has(chart)) {
        parts.set(chart, {});
      }
      return parts.get(chart)!;
    },
  };
  return { source, parts };
}

test('a list can put one of its own on the chart, once, until the module leaves', () => {
  const { source } = sourceOf('mine:');
  const chart = new IndicatorChart(indicators({ available: [source] }));
  const { fake } = chart;
  const api = fake.host.apis.indicators as IndicatorsApi;
  const { add } = source.inChart!(fake.scope());
  add!('mine:a');
  add!('mine:a');
  expect(api.active.map(({ id }) => id)).toEqual(['mine:a']);
  fake.host.set([]);
  expect(() => add!('mine:a')).not.toThrow();
});

test('also one that comes with an update', () => {
  const chart = new IndicatorChart(indicators({ available: [] as IndicatorSource[] }));
  const { source, parts } = sourceOf('mine:');
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  api.update({ available: [source] });
  expect([...parts]).toEqual([
    [chart.fake.scope(), { add: expect.any(Function) as unknown, inputsOf: expect.any(Function) as unknown }],
  ]);
});

test('a list hears what was set of each of its own, and not what follows the default', () => {
  const whole = (label: string) => ({ type: 'integer' as const, label, default: 10 });
  const { source } = sourceOf('mine:', { fast: whole('Fast'), slow: whole('Slow') });
  const chart = new IndicatorChart(indicators({ available: [source] }));
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  const { inputsOf } = source.inChart!(chart.fake.scope());
  api.add({ id: 'mine:a' as never, inputs: { fast: 12 } as never });
  api.add({ id: 'mine:a' as never });
  expect([inputsOf!('mine:a'), inputsOf!('mine:b')]).toEqual([[{ fast: 12 }, {}], []]);
});
