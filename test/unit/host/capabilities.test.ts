import { expect, test, vi } from 'vitest';
import { lookInside } from '../../../src/inside-rules.ts';
import { links } from '../../../src/links.ts';
import type { ModuleChart } from '../../../src/module-types.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import { places } from '../../../src/places.ts';
import { percent } from '../../../src/scales.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const all = { links, otherSymbols, places, percent };

test.each<[string, keyof typeof all, (chart: ModuleChart, given: never) => unknown]>([
  ['loadSymbol needs `otherSymbols`', 'otherSymbols', (chart, given) => chart.loadSymbol(given, 'AAA')],
  ['link needs `links`', 'links', (chart, given) => chart.link(given)],
  ['show needs `places`', 'places', (chart, given) => chart.show(given, 'latest')],
])('%s, and none of the others passes for it', async (message, own, call) => {
  const chart = new FakeChart();
  const asked = [vi.spyOn(chart, 'loadSymbol'), vi.spyOn(chart, 'link'), vi.spyOn(chart, 'show')] as {
    mock: { calls: unknown[] };
  }[];
  const module = fakeModule('a');
  chart.host.set([module]);
  for (const [name, given] of Object.entries(all)) {
    if (name !== own) {
      await expect((async () => call(module.charts[0]!, given as never))()).rejects.toThrow(message);
    }
  }
  expect(asked.flatMap(({ mock }) => mock.calls)).toEqual([]);
  await call(module.charts[0]!, all[own] as never);
  expect(asked.flatMap(({ mock }) => mock.calls)).toHaveLength(1);
});

test('the labels of an axis and the row of a legend are of their own kind too', () => {
  const chart = new FakeChart();
  const labels = fakeModule('labels', (module) => module.setScale({ labels: places as never }));
  const legend = fakeModule(
    'legend',
    ({ main }) => void main.addLayer({ draw() {}, legend: Object.assign(() => null, { view: places }) as never }),
  );
  chart.host.set([labels, legend]);
  chart.frame();
  expect(chart.errors.map(({ message }) => message)).toEqual([
    'Module "labels" failed: setScale: "labels" must come from @candlespan/chart-types/scales',
    'Module "legend" failed: The legend of a layer needs `legendRows` of @candlespan/core/legend-rows',
  ]);
});

test('only our own modules look inside, until they leave, and a module of others finds nothing by name', () => {
  const chart = new FakeChart();
  const inside = {} as Parameters<Parameters<typeof lookInside>[1]>[0];
  chart.inside = (take) => take(inside);
  const module = fakeModule('a');
  chart.host.set([module]);
  const take = vi.fn();
  lookInside(module.charts[0]!, take);
  expect(take.mock.calls).toEqual([[inside]]);
  expect(Object.keys(module.charts[0]!)).not.toContain('inside');
  chart.host.set([]);
  lookInside(module.charts[0]!, take);
  expect(take).toHaveBeenCalledTimes(1);
});
