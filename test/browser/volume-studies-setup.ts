import { expect, type Page } from '@playwright/test';
import type { VolumeStudiesApi, VolumeStudiesOptions } from '../../src/indicators/volume-studies.ts';
import { nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    byPrice: VolumeStudiesApi;
  }
}

export interface Setup {
  /** With the menu of the indicators. */
  indicators?: boolean;
  light?: boolean;
  polish?: boolean;
  width?: number;
  height?: number;
  /** Of a bar, in milliseconds. */
  step?: number;
  bars?: number;
  options?: VolumeStudiesOptions;
}

export async function mountStudies(page: Page, setup: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(({ indicators, light, polish, options, ...size }) => {
    const { harness } = window;
    const modules = [
      harness.theme(light ? harness.light : harness.dark),
      harness.language(polish ? harness.pl : { locale: 'en-US' }),
      ...(indicators ? [harness.indicators({ available: [harness.sma, harness.rsi] })] : []),
      harness.volumeStudies(options),
    ];
    window.chart = harness.mount({ ...size, bare: true, chart: { timezone: 'Etc/UTC', modules } });
    window.byPrice = (window.chart.chart.modules as unknown as { volumeStudies: VolumeStudiesApi }).volumeStudies;
  }, setup);
  await expect(page.locator('[data-part=legend]')).toContainText(/(Close|Zamkn\.|C)\s\d/);
  await nextFrame(page);
}

export const active = (page: Page) => page.evaluate(() => window.byPrice.active);
