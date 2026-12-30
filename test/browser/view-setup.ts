import { expect, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { ViewApi, ViewOptions } from '../../src/view.ts';
import { generateBars } from '../helpers/bars.ts';
import { open } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    view: ViewApi;
    changes: unknown[];
  }
}

const DAY = 86_400_000;
/** 1,000 days from 2024-01-01 to 2026-09-26. */
export const days = generateBars(1000, { start: Date.UTC(2024, 0, 1), step: DAY });

/** A chart whose pages have 100 days each, the newest first, with its API in window.view. */
export async function mountView(
  page: Page,
  { count = 10, chart = {}, options = {}, ...rest }: MountOptions & { count?: number; options?: ViewOptions } = {},
): Promise<void> {
  await open(page);
  const pages = Array.from({ length: count }, (_, i) => days.slice(1000 - (i + 1) * 100, 1000 - i * 100));
  await page.evaluate(
    ({ pages, chart, options, rest }) => {
      const { harness } = window;
      window.changes = [];
      window.chart = harness.mount({
        width: 800,
        pages,
        ...rest,
        chart: { ...chart, modules: [harness.view(options) as AnyModule] },
      });
      window.view = (window.chart.chart.modules as unknown as { view: ViewApi }).view;
    },
    { pages, chart, options, rest },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/Close\s\d/);
}

export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
