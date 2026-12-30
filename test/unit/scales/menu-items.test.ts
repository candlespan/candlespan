import { expect, test, vi } from 'vitest';
import { priceScale, type PriceScaleApi, type PriceScaleOptions } from '../../../src/scales.ts';
import { FakeChart } from '../../helpers/fake-module.ts';
import { groupsOf, placeIn, press, written } from '../../helpers/menu-parts.ts';

// The button needs a DOM.
vi.mock('../../../src/controls/menu-button.ts', () => ({ menuInRow: () => ({ show() {} }) }));

function mount(options: PriceScaleOptions = {}) {
  const chart = new FakeChart();
  chart.host.set([priceScale(options)]);
  const read = () => groupsOf(chart, placeIn('price-axis')).map(({ title, items }) => [title, ...written(items)]);
  return {
    chart,
    read,
    api: chart.host.apis.priceScale as PriceScaleApi,
    pick: (group: number, key: string) => press(groupsOf(chart, placeIn('price-axis'))[group]!.items, key),
  };
}

test('the price axis has what the button has, without the day, and picks the same', () => {
  const { chart, read, pick, api } = mount();
  expect(read()).toEqual([
    ['Price scale', '✓ Linear', 'Logarithmic'],
    ['Shown as', '✓ Price', 'Percent', 'Index 100'],
  ]);
  pick(0, 'logarithmic');
  pick(1, 'percent');
  expect(api.now).toMatchObject({ scale: 'logarithmic', labels: 'percent' });
  expect(
    read()
      .flat()
      .filter((each) => each?.startsWith('✓')),
  ).toEqual(['✓ Logarithmic', '✓ Percent']);
  expect(groupsOf(chart, placeIn('plot'))).toEqual([]);
});

test('nothing where a trader cannot change the scale', () => {
  expect(mount({ controls: false }).read()).toEqual([]);
  const { chart, read } = mount();
  chart.host.kept.setFixed(['priceScale.now']);
  expect(read()).toEqual([]);
});
