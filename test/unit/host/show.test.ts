import { expect, test } from 'vitest';
import type { ModuleChart } from '../../../src/module-types.ts';
import { places } from '../../../src/places.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

test('show needs its rules, and does nothing once the module has left', async () => {
  const chart = new FakeChart();
  let show!: ModuleChart['show'];
  chart.host.set([fakeModule('a', (module) => void (show = module.show))]);
  expect(await show(places, { from: 5 })).toBe(true);
  await expect((show as (place: object) => Promise<boolean>)({ from: 5 })).rejects.toThrow(
    'show needs `places` of @candlespan/core/places',
  );
  chart.host.set([]);
  expect(await show(places, 'latest')).toBe(false);
  expect([chart.shown, chart.errors]).toEqual([[{ from: 5 }], []]);
});
