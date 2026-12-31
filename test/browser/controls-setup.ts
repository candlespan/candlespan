import { expect, type Locator, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import type { Theme } from '../../src/types.ts';
import { FOUND } from '../helpers/found.ts';
import { nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    setTheme(name: 'dark' | 'light', controls?: Theme['controls']): void;
  }
}

export interface ControlsSetup {
  theme?: 'dark' | 'light';
  controls?: Theme['controls'];
  colors?: Partial<Theme>; // in place of those of the theme
  polish?: boolean;
  width?: number;
  height?: number;
  limit?: number;
  failed?: boolean; // the first load, so that there is a Retry button
}

/** A chart with every control that there is, in window.chart: the symbol search, and SMA and MACD with their menu. */
export async function mountControls(page: Page, setup: ControlsSetup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ found, setup: { theme = 'dark', controls, colors, polish, limit = 50, failed, width, height } }) => {
      const { harness } = window;
      const { sma, ema, rsi, macd } = harness;
      const own = [
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        harness.symbolSearch({ search: async () => found, delay: 0, limit }),
        harness.indicators({ available: [sma, ema, rsi, macd], initial: [{ id: 'sma' }, { id: 'macd' }] }),
      ];
      const modules = (name: 'dark' | 'light', controls?: Theme['controls']) => [
        harness.theme({ ...harness[name], ...colors, ...(controls && { controls }) }),
        ...own,
      ];
      window.chart = harness.mount({
        bare: true,
        bars: 300,
        unknownSymbol: failed,
        width,
        height,
        chart: { timezone: 'Etc/UTC', modules: modules(theme, controls) },
      });
      window.setTheme = (name, controls) => window.chart.chart.update({ modules: modules(name, controls) });
      window.api = (window.chart.chart.modules as unknown as { indicators: IndicatorsApi }).indicators;
    },
    { found: FOUND, setup },
  );
  if (setup.failed) {
    await expect(retry(page)).toBeVisible();
  } else {
    await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  }
  await nextFrame(page);
}

export const retry = (page: Page) => page.getByRole('button', { name: 'Retry' });
export const opener = (page: Page) => page.getByRole('button', { name: /^(Indicators|Wskaźniki)$/ });
export const search = (page: Page) => page.getByRole('combobox');
export const menu = (page: Page) => page.getByRole('menu');
export const form = (page: Page) => page.getByRole('dialog');
export const list = (page: Page) => page.locator('[data-part=symbol-list]');
/** Of MACD, which has a pane of its own. */
export const legendButtons = (page: Page) =>
  page.locator('[data-part=legend-row]', { hasText: 'MACD' }).locator('[data-part=legend-action]');

/** With the keyboard, so that the focus can be seen. */
export async function openMenu(page: Page): Promise<void> {
  await opener(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
}

/** The settings of MACD with a wrong value in the first field. */
export async function openForm(page: Page): Promise<void> {
  await legendButtons(page).first().focus();
  await page.keyboard.press('Enter');
  await form(page).locator('input').first().fill('30');
}

export async function openSearch(page: Page): Promise<void> {
  await search(page).fill('aa');
  await expect(page.getByRole('option').first()).toBeVisible();
}

export const css = (part: Locator, ...names: string[]) =>
  part.first().evaluate((each, names) => names.map((name) => getComputedStyle(each).getPropertyValue(name)), names);
