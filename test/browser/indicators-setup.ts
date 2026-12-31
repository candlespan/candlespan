import { expect, type Page } from '@playwright/test';
import type { ActiveIndicator, IndicatorsApi, IndicatorsOptions } from '../../src/indicators.ts';
import { nextFrame, open, openList } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

interface Look {
  polish?: boolean;
  light?: boolean;
}

export interface Setup extends Look, Pick<MountOptions, 'width' | 'height' | 'bars' | 'priceOffset'> {
  options?: Pick<IndicatorsOptions, 'controls' | 'legend'>;
}

declare global {
  interface Window {
    saved: string[]; // what onChange got, as JSON
    api: IndicatorsApi; // of window.chart
    setLook(look: Look): void;
  }
}

/** A chart in window.chart with these indicators. What it tells through onChange is kept in window.saved. */
export async function mountIndicators(page: Page, initial: ActiveIndicator[] = [], setup: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ initial, setup: { polish, light, options, ...size } }) => {
      const { harness } = window;
      const { sma, ema, rsi, macd } = harness;
      window.saved = [];
      const onChange = (active: readonly ActiveIndicator[]) => window.saved.push(JSON.stringify(active));
      const module = harness.indicators({
        available: [sma, ema, rsi, macd],
        initial: initial as never,
        onChange,
        ...options,
      });
      const modules = ({ polish, light }: Look) => [
        harness.theme(light ? harness.light : harness.dark),
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        module,
      ];
      window.chart = harness.mount({
        ...size,
        bare: true,
        chart: { timezone: 'Etc/UTC', modules: modules({ polish, light }) },
      });
      window.setLook = (look) => window.chart.chart.update({ modules: modules(look) });
      window.api = (window.chart.chart.modules as unknown as { indicators: IndicatorsApi }).indicators;
    },
    { initial, setup },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/(Close|Zamkn\.|C)\s\d/);
  await nextFrame(page);
}

export const setLook = (page: Page, look: Look) => page.evaluate((look) => window.setLook(look), look);

export const menuButton = (page: Page) => page.getByRole('button', { name: /^(Indicators|Wskaźniki)$/ });
/** By its short name. What it stands for comes after that. */
export const item = (page: Page, name: string) => page.getByRole('menuitem', { name: new RegExp(`^${name}( |$)`) });
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const form = (page: Page) => page.getByRole('dialog');
export const field = (page: Page, name: string) => form(page).getByLabel(new RegExp(`^${name}(: #[0-9a-f]{6})?$`));
export const chartRoot = (page: Page) => page.locator('[role=group]');

/** Opens the settings of an indicator with this name, as with the keyboard. That of the main pane is in the list. */
export async function openForm(page: Page, name: string, which: 'first' | 'last' = 'first'): Promise<void> {
  if (!(await button(page, `Settings of ${name}`).count())) {
    await openList(page);
  }
  await button(page, `Settings of ${name}`)[which]().focus();
  await page.keyboard.press('Enter');
  await expect(form(page)).toBeVisible();
}

/** The names in the legend of the next frame, without the values. */
export async function names(page: Page) {
  await nextFrame(page);
  return page.evaluate(() =>
    [...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.firstElementChild!.textContent),
  );
}

/** What onChange got: a text per call, with the first number of each indicator. */
export const saved = (page: Page) =>
  page.evaluate(() =>
    window.saved.map((json) =>
      (JSON.parse(json) as ActiveIndicator[]).map(({ id, inputs }) => `${id} ${inputs!.length ?? inputs!.fast}`).join(),
    ),
  );

/** Whether the element is inside the chart with the row above it, and inside the page. */
export const isInside = (page: Page, role: 'menu' | 'dialog') =>
  page.evaluate((role) => {
    const popup = document.querySelector(`[role=${role}]`)!.getBoundingClientRect();
    const box = window.chart.box.getBoundingClientRect();
    const page = document.documentElement;
    return (
      popup.left >= box.left &&
      popup.right <= box.right &&
      popup.top >= box.top &&
      popup.bottom <= box.bottom &&
      page.scrollWidth <= page.clientWidth
    );
  }, role);

/** The simple average of the last closes, as the legend writes it. */
export const expectedAverage = (page: Page, length: number) =>
  page.evaluate((length) => {
    const closes = window.harness
      .generateBars(120, { step: 86_400_000 })
      .slice(-length)
      .map(({ close }) => close);
    return (closes.reduce((sum, close) => sum + close) / length).toFixed(2);
  }, length);
