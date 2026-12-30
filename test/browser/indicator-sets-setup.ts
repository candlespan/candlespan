import { expect, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import type { SetsApi } from '../../src/indicators/sets.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import { nextFrame, open } from './chart-setup.ts';
import { menuButton, names } from './indicators-setup.ts';

declare global {
  interface Window {
    inEnglish(): void;
  }
}

export type ApiWithSets = IndicatorsApi & { readonly sets: SetsApi };

export const dialog = (page: Page) => page.getByRole('dialog');
export const inDialog = (page: Page, name: string | RegExp) =>
  dialog(page).getByRole('button', { name, exact: typeof name === 'string' });

/** Later than half a second after the step has come: nobody has read it sooner, so such a press is not meant. */
export async function press(page: Page, name: string | RegExp): Promise<void> {
  await expect(inDialog(page, name)).toBeVisible();
  await page.waitForTimeout(550);
  await inDialog(page, name).click();
}

/** By the menu, as a trader gets there. */
export async function openSets(page: Page): Promise<void> {
  await menuButton(page).click();
  await page.getByRole('menuitem', { name: /^(Indicator sets|Zestawy wskaźników)$/ }).click();
  await expect(dialog(page)).toBeVisible();
}

/** A chart in window.chart with a MACD, a volume and drawings, and two sets of the page. `user`: whose own sets it has. Missing: nobody can save. `first`: an indicator that it begins with. `folded`: so narrow that the button of the indicators is in "More". `keeps`: `layouts` after the indicators keep the chart of this user. */
export async function mount(
  page: Page,
  {
    user,
    polish = false,
    saved,
    first = 'MACD 12 26 9',
    folded = false,
    keeps = false,
  }: { user?: string; polish?: boolean; saved?: SavedChart; first?: string; folded?: boolean; keeps?: boolean } = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ user, polish, saved, folded, keeps }) => {
      const { harness } = window;
      const { sma, ema, rsi, macd } = harness;
      window.saved = [];
      const available = [
        {
          id: 'trend',
          name: 'Trend',
          active: [{ id: 'ema', inputs: { length: 12 } }, { id: 'ema', inputs: { length: 26 } }, { id: 'rsi' }],
        },
        { id: 'swing', name: 'Swing', active: [{ id: 'sma' }, { id: 'rsi', inputs: { length: 7 } }] },
      ] as const;
      const sets = harness.indicatorSets(user === undefined ? { storage: null, available } : { user, available });
      const module = harness.indicators({
        available: [sma, ema, rsi, macd],
        initial: [{ id: 'macd' }],
        onChange: (all) => window.saved.push(JSON.stringify(all)),
        sets,
      });
      // Before the indicators, because the last button goes first.
      const others = folded
        ? [
            harness.intervalMenu(),
            harness.navigation(),
            ...['Alerts', 'Orders', 'Positions', 'Help'].map((label) =>
              harness.customButton({ name: label.toLowerCase(), label, onPress() {} }),
            ),
          ]
        : [];
      const modules = [
        harness.theme(harness.dark),
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        harness.volume(),
        harness.drawings({ available: harness.drawingTools }),
        ...others,
        module,
        ...(folded ? [harness.more()] : []),
        ...(keeps
          ? [harness.layouts({ store: harness.layoutStore({ here: harness.localLayouts(user!) }), chart: 'main' })]
          : []),
      ];
      window.chart = harness.mount({
        ...(folded && { width: 320, height: 640 }),
        bare: true,
        chart: { timezone: 'Etc/UTC', modules, saved },
      });
      window.inEnglish = () =>
        window.chart.chart.update({
          modules: modules.map((each, i) => (i === 1 ? harness.language({ locale: 'en-US' }) : each)),
        });
      window.api = (window.chart.chart.modules as unknown as { indicators: ApiWithSets }).indicators;
    },
    { user, polish, saved, folded, keeps },
  );
  await expect.poll(() => names(page)).toContain(first);
  await nextFrame(page);
}
