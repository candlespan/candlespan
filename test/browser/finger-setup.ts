import type { Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';

export async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.evaluate(
    ([width, height]) => Object.assign(window.chart.box.style, { width: `${width}px`, height: `${height}px` }),
    [width, height],
  );
  await nextFrame(page);
}

/** Playwright gives Firefox and WebKit a finger, but their media queries do not know of it. */
export async function giveFinger(page: Page, browserName: string): Promise<void> {
  if (browserName === 'chromium') {
    return;
  }
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query) => real(query === '(any-pointer: coarse)' ? 'all' : query);
  });
}
