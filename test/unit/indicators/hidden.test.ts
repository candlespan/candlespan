import { expect, test, vi } from 'vitest';
import { macd, sma, type ActiveIndicator } from '../../../src/indicators.ts';
import type { Frame, PointerAt } from '../../../src/module-types.ts';
import { layersOf } from '../../../src/chart/panes.ts';
import { themeOf } from '../../helpers/fake-module.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import type { IndicatorsApi } from '../../../src/indicators.ts';

const bars = barsOf([10, 20, 30, 40, 50]);
const frame = {
  bars,
  from: 0,
  to: 4,
  width: 50,
  height: 100,
  barWidth: 10,
  bodyWidth: 7,
  theme: themeOf('#000000'),
  x: (index: number) => index * 10,
  y: (value: number) => 100 - value,
  index: (x: number) => Math.round(x / 10),
} as unknown as Frame;
const at = (x: number, y: number) => ({ x, y, reach: 6, index: frame.index(x) }) as PointerAt;

function setup(initial: ActiveIndicator[]) {
  const onChange = vi.fn();
  const chart = new IndicatorChart(indicators({ available: [sma, macd], initial: initial as never, onChange }));
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  const shown = (pane = 0) => chart.frame({ bars })[pane]!.layers[0]!;
  const hit = (point: PointerAt) => layersOf(chart.fake.host.panes[0]!)[0]!.hit!(point, frame);
  return { chart, api, onChange, shown, hit };
}
const two = { id: 'sma', inputs: { length: 1 } } as const;

test('a hidden one draws nothing, takes no room, and its row says so', () => {
  const { api, shown, onChange } = setup([two]);
  expect(shown()).toMatchObject({ range: { min: 10, max: 50 }, label: 'SMA 1', texts: ['$50'] });
  api.change(api.active[0]!, { hidden: true });
  expect(shown()).toMatchObject({
    range: null,
    lines: [],
    row: { label: 'SMA 1', values: [], note: { text: 'hidden', kind: 'quiet' } },
  });
  expect(api.active).toMatchObject([{ id: 'sma', hidden: true, inputs: { length: 1 } }]);
  expect(onChange).toHaveBeenCalledTimes(1);
  // What is stored starts like this.
  expect(setup(api.active as ActiveIndicator[]).shown().lines).toEqual([]);
});

test('shown again it is as it was, and nothing about it stays in the store', () => {
  const { api, shown } = setup([{ ...two, hidden: true }]);
  api.change(api.active[0]!, { hidden: false });
  expect(shown().lines).toHaveLength(1);
  expect(api.active[0]).not.toHaveProperty('hidden');
});

test('hiding what is hidden is no change: nobody is told, and nothing is stored', () => {
  const { api, onChange, chart } = setup([two]);
  api.change(api.active[0]!, { hidden: false });
  expect(onChange).not.toHaveBeenCalled();
  expect(chart.fake.host.kept.saved.layout).toBeUndefined();
  api.change(api.active[0]!, { hidden: true });
  api.change(api.active[0]!, { hidden: true });
  expect(onChange).toHaveBeenCalledOnce();
});

test('one change can have new inputs and hide it', () => {
  const { api } = setup([two]);
  api.change(api.active[0]!, { inputs: { length: 3 }, hidden: true });
  expect(api.active).toMatchObject([{ inputs: { length: 3 }, hidden: true }]);
});

test('inputs change while it is hidden, and it stays hidden', () => {
  const { api, shown } = setup([{ ...two, hidden: true }]);
  api.change(api.active[0]!, { inputs: { length: 2 } });
  expect(shown()).toMatchObject({ lines: [], label: 'SMA 2' });
});

test('hiding it does not calculate again', () => {
  const calculate = vi.fn(sma.calculate);
  const chart = new IndicatorChart(indicators({ available: [{ ...sma, calculate }], initial: [two] }));
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  for (const isHidden of [false, true, false]) {
    api.change(api.active[0]!, { hidden: isHidden });
    chart.frame({ bars });
  }
  // Once for the bars: `frame` gives the same ones.
  expect(calculate).toHaveBeenCalledTimes(1);
});

test('its line is something for a menu only, and a hidden one is not there', () => {
  const { api, shown, hit } = setup([two]);
  shown();
  expect(hit(at(20, 70))).toMatchObject([{ distance: 0, items: 'row', press: undefined, drag: undefined }]);
  expect(hit(at(20, 50))).toEqual([]);
  api.change(api.active[0]!, { hidden: true });
  shown();
  expect(hit(at(20, 70))).toEqual([]);
});
