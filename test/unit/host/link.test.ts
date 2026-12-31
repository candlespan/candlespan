import { expect, test, vi } from 'vitest';
import { links } from '../../../src/links.ts';
import type { LinksChart, OwnLinkRules } from '../../../src/link-rules.ts';
import type { Frame, ModuleChart } from '../../../src/module-types.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

test('link needs its rules', () => {
  let link!: ModuleChart['link'];
  new FakeChart().host.set([fakeModule('a', (module) => void (link = module.link))]);
  expect(() => link({} as OwnLinkRules)).toThrow('link needs `links` of @candlespan/core/links');
});

test('the crosshair of another chart goes with the module that has shown it, and nobody hears of it any more', () => {
  const repaint = vi.fn();
  const chart = {
    dom: { around: {} },
    own: { crosshair: null, showsCrosshair: () => true },
    picture: { repaint },
  } as unknown as LinksChart;
  const all = (links as OwnLinkRules).create(chart);
  const module = { left: false, unwatch: [] as (() => void)[], run: (run: () => void) => (run(), true) };
  const { crosshair } = all.of(module);
  const heard = vi.fn();
  crosshair.watch(heard);
  crosshair.show({ index: 3, price: null });
  crosshair.show({ index: 4, price: null });
  all.drawn({ index: 1, price: 2 });
  const frame = { x: (index: number) => 10 * index, y: () => NaN, height: 100 } as unknown as Frame;
  expect(all.crossOn(frame)).toEqual({ x: 40, y: NaN, linked: true });
  expect(module.unwatch).toHaveLength(2);
  module.left = true;
  for (const end of module.unwatch) {
    end();
  }
  crosshair.show({ index: 5, price: null });
  all.drawn(null);
  expect([all.crossOn(frame), heard.mock.calls]).toEqual([undefined, [[{ index: 1, price: 2 }]]]);
  expect(repaint).toHaveBeenCalledTimes(3);
});
