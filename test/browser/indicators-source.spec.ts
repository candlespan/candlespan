// Saved entries that wait for a list which arrives later: what a trader sees and can press meanwhile.
import { expect, test, type Page } from '@playwright/test';
import type { LaterIndicator, SourceState } from '../../src/indicators.ts';
import { colored, nextFrame, open } from './chart-setup.ts';
import { button, chartRoot } from './indicators-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    /** The next state of the list. `arrived` puts "Trend" into it. */
    setSource(state: Partial<SourceState>, arrived?: boolean): void;
    sourceReloads(): number;
    sourceSpoken: string[];
  }
}

interface Setup extends Pick<MountOptions, 'width'> {
  polish?: boolean;
  controls?: boolean;
}

async function mountSource(page: Page, { polish, controls = true, ...size }: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ polish, controls, size }) => {
      const { harness } = window;
      const { sma, rsi, FakeSource } = harness;
      const source = new FakeSource();
      const trend: LaterIndicator = {
        ...{
          id: 'list:4f1c',
          name: 'Trend',
          pane: 'main',
          runs: 'price',
          plots: { value: { type: 'line', color: 'color' } },
        },
        inputs: {
          length: { type: 'integer', label: 'Length', default: 3 },
          color: { type: 'color', label: 'Color', default: '#ff00ff' },
        },
        run: async ({ bars }) => ({ type: 'values', values: { value: bars.map(({ close }) => close) }, warmup: 0 }),
      };
      window.sourceReloads = () => source.reloads;
      window.setSource = (state, arrived) =>
        source.set({ ...state, ...(arrived && { groups: [{ title: { text: 'My list' }, indicators: [trend] }] }) });
      window.sourceSpoken = [];
      const initial = [{ id: 'sma' }, { id: 'list:4f1c', name: 'Trend', inputs: { length: 7 } }, { id: 'rsi' }];
      const modules = [
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        harness.indicators({ available: [sma, rsi, source], initial, controls }),
      ];
      window.chart = harness.mount({ ...size, chart: { timezone: 'Etc/UTC', modules } });
      for (const region of window.chart.box.querySelectorAll('[aria-live]')) {
        const hear = () => region.textContent && window.sourceSpoken.push(region.textContent);
        new MutationObserver(hear).observe(region, { childList: true, characterData: true, subtree: true });
      }
    },
    { polish, controls, size },
  );
  await nextFrame(page);
}

const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Trend' });
const set = (page: Page, state: Partial<SourceState>, arrived?: boolean) =>
  page.evaluate(([state, arrived]) => window.setSource(state, arrived), [state, arrived] as const);

for (const [name, setup, loading, failed] of [
  ['English', {}, 'Trendloading', 'Trendnot loaded: sign in'],
  ['Polish, on a phone', { polish: true, width: 390 }, 'Trendładowanie', 'Trendnie wczytano: sign in'],
] as const) {
  test(`from the first frame to the arrived list, in ${name}`, async ({ page }) => {
    await mountSource(page, setup);
    await expect(row(page)).toHaveText(loading);
    expect(await colored(page, '#ff00ff')).toBe(0);
    await set(page, { status: 'failed', problem: { text: 'sign in' } });
    await expect(row(page)).toHaveText(failed);
    const { right, end } = await row(page).evaluate((row) => ({
      right: row.getBoundingClientRect().right,
      end: row.closest('[role=group]')!.getBoundingClientRect().right,
    }));
    expect(right).toBeLessThan(end);
    await set(page, { status: 'ready', problem: undefined }, true);
    await expect(row(page)).toHaveText(/^Trend 7\d+[.,]\d+$/);
    await nextFrame(page);
    expect(await colored(page, '#ff00ff')).toBeGreaterThan(200);
  });
}

test('"Try again" and "Remove" with controls: false, by keyboard', async ({ page }) => {
  await mountSource(page, { controls: false });
  await set(page, { status: 'failed' });
  await button(page, 'Try again: Trend').press('Enter');
  expect(await page.evaluate(() => window.sourceReloads())).toBe(1);
  await expect(button(page, 'Try again: Trend')).toBeFocused();
  // The list says that it is on its way again, and the button goes.
  await set(page, { status: 'loading' });
  await expect(row(page)).toHaveText('Trendloading');
  await expect(chartRoot(page)).toBeFocused();
  await set(page, { status: 'failed' });
  await button(page, 'Remove Trend').press('Enter');
  await expect(row(page)).toHaveCount(0);
});

test('"not loaded" is spoken once, "loading" is not', async ({ page }) => {
  await mountSource(page);
  await set(page, { status: 'failed' });
  await expect
    .poll(() => page.evaluate(() => window.sourceSpoken))
    .toContainEqual(expect.stringContaining('not loaded'));
  await set(page, { status: 'failed' });
  await nextFrame(page);
  await nextFrame(page);
  const spoken = await page.evaluate(() => window.sourceSpoken);
  expect(spoken.filter((text) => text.includes('not loaded'))).toHaveLength(1);
  expect(spoken.join()).not.toContain('loading');
});
