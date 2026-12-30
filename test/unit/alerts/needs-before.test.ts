import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { alertsIn } from '../../../src/storage/alerts.ts';
import { bar, chartWith, fakeBrowser, NOW } from '../../helpers/alerts-chart.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';

beforeEach(fakeBrowser);
afterEach(() => vi.unstubAllGlobals());

test('the bar of an alert stays loaded while the alert waits on this chart', async () => {
  const chart = await chartWith({ source: alertsIn('ann', 'demo', memoryTable()) });
  const needs = () => [NOW, NOW + 1].map((time) => chart.layer().needsBefore(time));
  expect(needs()).toEqual([false, false]);
  await chart.api.add({ symbolId: 'AAPL', price: 100 });
  await chart.pass(0);
  expect(needs()).toEqual([false, true]);
  await chart.show('MSFT');
  expect(needs()).toEqual([false, false]);
  chart.cleanup();
});

test('it needs none of a bar that is not loaded: that one was asked for on its own', async () => {
  const chart = await chartWith({ source: alertsIn('ann', 'demo', memoryTable()) });
  await chart.api.add({ symbolId: 'AAPL', price: 200 });
  await chart.pass(0);
  chart.draw(bar(5, 99), bar(6, 99));
  chart.api.update({});
  await chart.pass(0);
  expect(chart.layer().needsBefore(bar(6, 99).time)).toBe(false);
  chart.cleanup();
});
