// What the chart says on its own: that an alert has fired, and that nobody knows of any.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { chartWith, fakeBrowser, hit, plainServer } from '../../helpers/alerts-chart.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';

beforeEach(fakeBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('one that fires says it on a card, with its own words and the clock of the chart', async () => {
  const { server, source } = plainServer([alertAt(100, { text: 'Sell half' }), alertAt(101)]);
  for (const [timezone, clock] of [
    ['America/New_York', 'EST'],
    [undefined, 'UTC'],
  ] as const) {
    server.alerts = [alertAt(100, { text: 'Sell half' }), alertAt(101)];
    const onFire = vi.fn<(alert: unknown) => void>();
    const chart = await chartWith({ source, onFire }, { timezone });
    server.alerts = [alertAt(100, { text: 'Sell half', ...hit(100.2) }), alertAt(101)];
    server.changed();
    await settle();
    expect(chart.said()).toMatch(new RegExp(`AAPL reached 100\\.00 Sell half · At 100\\.20, .* ${clock}`));
    expect(onFire.mock.calls).toEqual([[chart.api.now.all[0]]]);
    server.alerts = [alertAt(101, hit(101))];
    server.changed();
    await settle();
    expect(chart.said()).toMatch(/AAPL reached 101\.00 At 101\.00/);
  }
});

test('without onFire an alert fires all the same, and what onFire throws is told to the page', async () => {
  for (const onFire of [
    undefined,
    () => {
      throw new Error('mine');
    },
    async () => {
      throw new Error('mine');
    },
  ]) {
    const { server, source } = plainServer([alertAt(100)]);
    const chart = await chartWith({ source, onFire });
    server.alerts = [alertAt(100, hit(100))];
    server.changed();
    await settle();
    expect([chart.said().includes('AAPL reached 100.00'), chart.errors]).toEqual([true, onFire ? ['mine'] : []]);
  }
});

test('a source that is away is said on the chart and in the list, where it can be asked again', async () => {
  const { source } = plainServer([alertAt(100)]);
  const asked = vi.spyOn(source, 'getAlerts').mockRejectedValue(new Error('down'));
  const chart = await chartWith({ source });
  expect([chart.notice, chart.api.now.status]).toEqual(['Alerts unavailable', 'failed']);
  expect(chart.menuAt('plot', 100)).toEqual([]);
  chart.api.open();
  asked.mockRestore();
  await chart.press('Retry');
  await chart.pass(0);
  expect([chart.notice, chart.api.now.status]).toEqual([null, 'ready']);
});

test('a first list that takes long is said', async () => {
  const { source } = plainServer([]);
  vi.spyOn(source, 'getAlerts').mockReturnValue(new Promise(() => {}));
  const chart = await chartWith({ source });
  expect(chart.notice).toBeNull();
  await chart.pass(1000);
  expect(chart.notice).toBe('Loading alerts');
});
