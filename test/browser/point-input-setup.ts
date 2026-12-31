import type { Page } from '@playwright/test';
import type { InputTakerOptions } from '../helpers/input-taker.ts';
import { nextFrame } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { at, ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    taker: ReturnType<Window['harness']['inputTaker']>;
    under: ReturnType<Window['harness']['pickable']>; // a line at 105 that can be pressed
  }
}

/** A chart with a module that has taken the input, and one with a line at 105. Returns the height of the line. */
export async function mountTaker(
  page: Page,
  options: InputTakerOptions & { isOff?: boolean } = {},
  chart: MountOptions = {},
): Promise<number> {
  await ready(page, chart);
  await page.evaluate(({ isOff, ...options }) => {
    window.taker = window.harness.inputTaker(options);
    window.under = window.harness.pickable([{ name: 'line', value: 105, title: 'Line', menu: true }]);
    window.chart.chart.update({ modules: [window.taker, window.under] });
    if (!isOff && !options.atOnce) {
      window.taker.start();
    }
  }, options);
  await nextFrame(page);
  return Math.round(await heightOf(page, 105));
}

/** What the input has heard since the last call, without the mouse that presses nothing. */
export const heard = async (page: Page) => (await allHeard(page)).filter((each) => !/^(move|out)/.test(each));
export const allHeard = (page: Page) => page.evaluate(() => window.taker.heard.splice(0));

export const click = async (page: Page, x: number, y: number, options?: Parameters<Page['mouse']['click']>[2]) =>
  page.mouse.click(...(await at(page, x, y)), options);

/** What the line under it has heard since the last call. */
export const under = (page: Page) => page.evaluate(() => window.under.seen.splice(0));

export const touchAction = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('[aria-roledescription]')!).touchAction);
export const cursor = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('[aria-roledescription]')!).cursor);

/** Writes the time of the bar under the crosshair so that a test can tell it from every other text. Needs `recordTexts`. */
export const nameCross = async (page: Page) => {
  await page.evaluate(() =>
    window.chart.chart.update({
      timeAxis: { format: (time, kind) => (kind === 'crosshair' ? `cross ${time / 86_400_000}` : '') },
    }),
  );
  await nextFrame(page);
};

type Texts = { texts: { text: string }[] };

/** The price and the day of the crosshair in every frame since the last call. */
export const crosses = (page: Page) =>
  page.evaluate(() => {
    const texts = (window as unknown as Texts).texts.splice(0).map(({ text }) => text);
    return texts.flatMap((text, i) => (text.startsWith('cross') ? `${texts[i - 1]} ${text}` : []));
  });
