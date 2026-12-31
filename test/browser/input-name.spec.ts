// A focused chart holds new prices back. Its name must catch up once that reason is gone.
import { expect, test, type Page } from '@playwright/test';
import { confirmLive, nextFrame } from './chart-setup.ts';
import { ready } from './input-setup.ts';

const root = (page: Page) => page.locator('[role=group]');

const emit = (page: Page, close: number) =>
  page.evaluate((close) => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
  }, close);

async function named(page: Page, close: number): Promise<void> {
  await expect(root(page)).toHaveAttribute('aria-label', `AAPL, 1D, ${close}.00`);
}

/** The name of a focused chart keeps the price, and says of what time it is. */
async function held(page: Page, close: string): Promise<void> {
  await expect(root(page)).toHaveAttribute(
    'aria-label',
    new RegExp(`^AAPL, 1D, ${close} at \\d+:\\d\\d:\\d\\d\\s[AP]M$`),
  );
}

/** A focused chart whose name is one price behind its legend. */
async function behind(page: Page): Promise<void> {
  await emit(page, 101);
  await named(page, 101);
  await root(page).focus();
  await emit(page, 102);
  await expect(page.locator('[data-part=legend]')).toContainText('Close 102.00');
  await held(page, '101.00');
}

test.beforeEach(async ({ page }) => {
  await ready(page);
  await confirmLive(page);
});

// As on a return to a hidden tab: no frame ran there, and the focus event can come before the first one.
test('focus and blur that come before the frame name the current price', async ({ page }) => {
  await behind(page);
  const dispatch = (type: string) =>
    root(page).evaluate((root, type) => void root.dispatchEvent(new FocusEvent(type)), type);
  await dispatch('blur');
  await page.evaluate(() => {
    const held: FrameRequestCallback[] = [];
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => held.push(callback);
    Object.assign(window, {
      release: () => {
        window.requestAnimationFrame = real;
        held.forEach(real);
      },
    });
  });
  await emit(page, 103);
  await dispatch('focus');
  await held(page, '103.00');
  await emit(page, 104);
  await dispatch('blur');
  await named(page, 104);
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await nextFrame(page);
  await named(page, 104);
});

/** Firefox and WebKit fire no blur when a focused element is moved, so it just stops being the active one. */
const moves: [string, (page: Page) => Promise<void>][] = [
  ['a moved chart', (page) => page.evaluate(() => void document.body.append(window.chart.box))],
  [
    'a moved shadow host',
    async (page) => {
      await page.evaluate(() => {
        const host = document.body.appendChild(document.createElement('div'));
        host.attachShadow({ mode: 'open' }).append(window.chart.box);
        Object.assign(window, { host });
      });
      await nextFrame(page);
      await root(page).focus();
      await emit(page, 102.5);
      await expect(page.locator('[data-part=legend]')).toContainText('Close 102.50');
      await held(page, '102.00');
      await page.evaluate(() => void document.body.prepend((window as unknown as { host: Element }).host));
    },
  ],
];

for (const [name, move] of moves) {
  test(`${name} is named with the current price from the next tick`, async ({ page }) => {
    await behind(page);
    await move(page);
    await expect(root(page)).not.toBeFocused();
    await emit(page, 103);
    await named(page, 103);
  });
}

// zone.js runs Angular's change detection after every MutationObserver callback, which can change the DOM again.
test('a held price does not make the chart observe the host page', async ({ page }) => {
  await page.addInitScript(() => {
    const observers: string[] = [];
    Object.assign(window, { observers });
    window.MutationObserver = class extends MutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        // The code of Playwright creates one too.
        const { stack } = new Error();
        if (stack!.includes('/src/')) {
          observers.push(stack!);
        }
      }
    };
  });
  await ready(page);
  await confirmLive(page);
  await behind(page);
  expect(await page.evaluate(() => (window as unknown as { observers: string[] }).observers)).toEqual([]);
});

test('the time of a held price follows the clock of the chart at once', async ({ page }) => {
  await behind(page);
  const setZone = (timezone: string) => page.evaluate((timezone) => window.chart.chart.update({ timezone }), timezone);
  const hour = async () => {
    const label = (await root(page).getAttribute('aria-label'))!;
    const [, hour, half] = /^AAPL, 1D, 102\.00 at (\d+):\d\d:\d\d\s([AP]M)$/.exec(label) ?? [];
    return (Number(hour) % 12) + (half === 'PM' ? 12 : 0);
  };
  await setZone('UTC');
  await nextFrame(page);
  const inUtc = await hour();
  await setZone('Asia/Tokyo');
  await nextFrame(page);
  // Nine hours later, or ten when the hour ends between the two.
  expect([9, 10]).toContain(((await hour()) - inUtc + 24) % 24);
});
