import { expect, test } from '@playwright/test';
import { alertAt } from '../helpers/some-alerts.ts';
import { api, lineAt, mountAlerts, priceAt, serve } from './alerts-setup.ts';

test('an alert is a line at its price until it fires, and its record keeps the time and the price', async ({
  page,
}) => {
  await mountAlerts(page, []);
  const price = await priceAt(page, 200);
  await serve(page, [alertAt(price), alertAt(price + 1, { symbolId: 'MSFT' }), alertAt(price - 1, { paused: true })]);
  await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);
  expect(await lineAt(page, price + 1)).toBe(0);
  expect(await lineAt(page, price - 1)).toBe(0);
  expect(await api(page, ({ now }) => [now.status, now.all.length, now.active.map(({ rule }) => rule.price)])).toEqual([
    'ready',
    3,
    [price],
  ]);

  const fired = { time: Date.UTC(2026, 3, 30, 14, 6), price: price + 0.2 };
  await serve(page, [alertAt(price, { fired })]);
  await expect.poll(() => lineAt(page, price)).toBe(0);
  expect(await api(page, ({ now }) => [now.active, now.all.map((each) => each.fired)])).toEqual([[], [fired]]);
});

for (const scale of ['percent', 'logarithm'] as const) {
  test(`with the scale "${scale}" the line stands at the real price`, async ({ page }) => {
    await mountAlerts(page, [], {}, scale);
    const price = await priceAt(page, 200);
    await serve(page, [alertAt(price)]);
    await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);
    expect(await lineAt(page, price + 1)).toBe(0);
  });
}

test('without a source, or after the sign out, nothing of an account is left', async ({ page }) => {
  await mountAlerts(page, []);
  const price = await priceAt(page, 200);
  await serve(page, [alertAt(price)]);
  await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);
  await api(page, (alerts) => alerts.update({ source: null }));
  expect(await lineAt(page, price)).toBe(0);
  expect(await api(page, ({ now }) => now)).toEqual({
    all: [],
    active: [],
    status: 'off',
    pending: [],
    canUndo: false,
  });
});

test('a new price stands as "saving" until the list has it, and can be taken back', async ({ page }) => {
  await mountAlerts(page, []);
  const price = await priceAt(page, 200);
  await api(
    page,
    (alerts, price) => {
      const { server } = window;
      server.save = () => new Promise((resolve) => (server.answer = resolve));
      void alerts.add({ symbolId: 'AAPL', price });
    },
    price,
  );
  expect(await lineAt(page, price)).toBeGreaterThan(20);
  expect(await api(page, ({ now }) => [now.all.length, now.pending.length])).toEqual([0, 1]);
  await page.evaluate(
    (alerts) => {
      window.server.alerts = alerts;
      window.server.answer();
    },
    [alertAt(price)],
  );
  await expect.poll(() => api(page, ({ now }) => [now.active.length, now.pending.length])).toEqual([1, 0]);
  expect(await lineAt(page, price)).toBeGreaterThan(20);
});
