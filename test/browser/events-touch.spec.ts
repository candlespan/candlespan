import { expect, test, type Page } from '@playwright/test';
import { dividend, news } from '../helpers/some-events.ts';
import { api, mountEvents, placeOf, settled } from './events-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

const dialog = (page: Page) => page.getByRole('dialog', { name: /AAPL$/ });

async function setup(page: Page, browserName: string) {
  await mountEvents(
    page,
    {
      source: [
        news('2026-04-28', { title: 'A headline that is so long that a phone has no room for it in a single line' }),
        dividend('2026-04-26'),
      ],
    },
    { width: 390, height: 600 },
  );
  const { x, height } = await placeOf(page, 2);
  return { touch: await toucher(page, browserName), x, y: height - 22 };
}

test('a finger has 22 px to each side of a sign', async ({ page, browserName }) => {
  const { touch, x, y } = await setup(page, browserName);
  await tap(touch, x + 23, y);
  await tap(touch, x, y - 23);
  expect(await api(page, (events) => events.isOpen)).toBe(false);
  await tap(touch, x + 21, y);
  await expect(dialog(page).getByRole('heading', { name: /^A headline/ })).toBeFocused();
});

test('a swipe over a sign moves the chart and opens nothing', async ({ page, browserName }) => {
  const { touch, x, y } = await setup(page, browserName);
  await touch('start', [0, x, y]);
  for (const way of [15, 30, 45]) {
    await touch('move', [0, x + way, y]);
  }
  await touch('end', [0, x + 45, y]);
  expect(await api(page, (events) => events.isOpen)).toBe(false);
  expect((await placeOf(page, 2)).x).toBeGreaterThan(x + 20);
});

test('a finger that rests on a sign opens its menu', async ({ page, browserName }) => {
  const { touch, x, y } = await setup(page, browserName);
  await touch('start', [0, x, y]);
  await page.waitForTimeout(600);
  await touch('end', [0, x, y]);
  await expect(page.getByRole('menuitem', { name: 'Hide News' })).toBeVisible();
  expect(await api(page, (events) => events.isOpen)).toBe(false);
});

test('on a phone the list is a sheet as wide as the page, with room for a finger and nothing cut off', async ({
  page,
  browserName,
}) => {
  await setup(page, browserName);
  await page.getByRole('button', { name: 'Events' }).click();
  await settled(page);
  const card = dialog(page).locator('[data-part=dialog]');
  const box = (await card.boundingBox())!;
  expect([box.x, box.width, Math.round(box.y + box.height)]).toEqual([0, 390, 700]);
  expect(
    await card.evaluate(
      (element) =>
        [...element.querySelectorAll('*')].filter(
          (each) =>
            each.scrollWidth > each.clientWidth + 1 &&
            getComputedStyle(each).overflow !== 'visible' &&
            each.clientWidth > 1,
        ).length,
    ),
  ).toBe(0);
  const targets = [
    ...(await dialog(page).locator('label').all()),
    ...(await dialog(page).getByRole('listitem').getByRole('button').all()),
  ];
  expect(targets.length).toBe(7);
  for (const each of targets) {
    expect((await each.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});
