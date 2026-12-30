import { expect, type Page } from '@playwright/test';
import type { Bar } from '../../src/types.ts';
import { nextFrame } from './chart-setup.ts';
import { heightOf, seen } from './hits-setup.ts';
import { move, shown } from './input-setup.ts';
import { rows } from './modules-setup.ts';

declare global {
  interface Window {
    scales: ReturnType<Window['harness']['logScale']>;
    told: string[]; // the scale in every report of the state, or what was spoken
  }
}

export const scale = (page: Page) => page.evaluate(() => window.chart.chart.state.scale);

export const told = (page: Page) => page.evaluate(() => window.told.splice(0));

/** The newest bar with other prices, `count` times, each in a frame of its own. */
export async function tick(page: Page, changes: Partial<Bar>, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.evaluate(
      ({ changes, i }) => {
        const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
        window.chart.feed.emit({ ...last, close: last.close + i / 100, ...changes });
      },
      { changes, i },
    );
    await nextFrame(page);
  }
}

/** Days that open and close at one price each. */
export const daysAt = (closes: readonly number[], first = Date.UTC(2020, 0, 1)): Bar[] =>
  closes.map((close, i) => ({ time: first + i * 86_400_000, open: close, high: close, low: close, close }));

/** Keeps in window.told what a screen reader says about the rows. */
export const listen = (page: Page) =>
  page.evaluate(() => {
    window.told = [];
    const region = document.querySelector('[role=group] > [aria-live]:not([data-part])')!;
    const observer = new MutationObserver(() => window.told.push(region.textContent!));
    observer.observe(region, { childList: true, characterData: true, subtree: true });
  });

/** Takes the line at 105 and moves it by 40 px. Returns where the pointer is. */
export async function grab(page: Page): Promise<number> {
  const y = Math.round(await heightOf(page, 105));
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40, 4);
  expect((await seen(page)).value).toBeLessThan(104.9);
  return y + 40;
}

/** What has to stay during a drag. */
export const still = async (page: Page) => {
  const { range } = await shown(page);
  const { value } = await seen(page);
  return { range, value, place: await heightOf(page, value), rows: await rows(page), scale: await scale(page) };
};

/** The bar `later` days after the last one, with other prices. */
export async function emit(page: Page, changes: Partial<Bar>, later = 0): Promise<void> {
  await page.evaluate(
    ({ changes, later }) => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, time: last.time + later * 86_400_000, ...changes });
    },
    { changes, later },
  );
  await nextFrame(page);
}
