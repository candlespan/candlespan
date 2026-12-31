// Looks that are loaded later and changed while the chart runs. How they overtake each other: test/unit/theme/themes.test.ts.
import { expect, test, type Page } from '@playwright/test';
import type { Theme } from '../../src/types.ts';
import { colored, firstHistory, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    bring: (theme: Theme) => void;
    use(name: string): Promise<string>;
  }
}

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('[role=group]')!).backgroundColor);

/** A dark chart that can change to `light`, once the test lets that arrive, and to `bad`. */
async function mountLooks(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    const { mount, themes, dark, language } = window.harness;
    const looks = themes({
      available: {
        dark,
        light: () => new Promise<Theme>((resolve) => (window.bring = resolve)),
        bad: { ...dark, up: 'nope' },
      },
      initial: 'dark',
    });
    window.chart = mount({ bare: true, chart: { modules: [looks, language({ locale: 'en-US' })] } });
    const { modules } = window.chart.chart as unknown as { modules: { themes: { use(name: string): Promise<void> } } };
    window.use = (name) =>
      modules.themes.use(name).then(
        () => 'done',
        (error: Error) => error.message,
      );
  });
  await expect.poll(() => colored(page, '#75bbff')).toBeGreaterThan(100);
}

test('a swap changes the look and nothing else: no request, the same zoom, the bars and the focus stay', async ({
  page,
}) => {
  await mountLooks(page);
  await page.locator('[role=group]').focus();
  for (const key of ['ArrowLeft', 'ArrowLeft', '+']) {
    await page.keyboard.press(key);
  }
  await firstHistory(page);
  const place = () =>
    page.evaluate(() => {
      const { viewState } = window.chart.chart as unknown as { viewState: { barWidth: number; right: number } };
      return [
        JSON.stringify(viewState),
        window.chart.feed.calls.length,
        document.activeElement === document.querySelector('[role=group]'),
      ];
    });
  const before = await place();
  const swap = page.evaluate(() => window.use('light'));
  await page.waitForFunction(() => typeof window.bring === 'function');
  expect(await background(page)).toBe('rgb(16, 17, 20)');
  await page.evaluate(() => window.bring(window.harness.light));
  expect(await swap).toBe('done');
  expect(await background(page)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => colored(page, '#175bb6')).toBeGreaterThan(100);
  expect(await colored(page, '#75bbff')).toBe(0);
  expect(await place()).toEqual(before);
});

test('one that cannot be painted: the look stays, `onError` hears of it, and the next pick works', async ({ page }) => {
  await mountLooks(page);
  const message = 'The theme "bad" cannot be used: Invalid theme color "up": nope';
  expect(await page.evaluate(() => window.use('bad'))).toBe(message);
  expect(await background(page)).toBe('rgb(16, 17, 20)');
  expect(await errors(page)).toEqual([`module-error Module "themes": ${message}`]);
  const swap = page.evaluate(() => window.use('light'));
  await page.waitForFunction(() => typeof window.bring === 'function');
  await page.evaluate(() => window.bring(window.harness.light));
  expect(await swap).toBe('done');
});

test('until the first theme is there the chart is an empty area, never another look', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { mount, themes, light, language } = window.harness;
    const later = () => new Promise<Theme>((resolve) => setTimeout(resolve, 80, light));
    const looks = themes({ available: { light: later }, initial: 'light', background: '#fafafa' });
    window.chart = mount({
      bare: true,
      pages: ['pending'],
      chart: { modules: [looks, language({ locale: 'en-US' })] },
    });
    const root = document.querySelector<HTMLElement>('[role=group]')!;
    const seen: string[] = [];
    // Until the theme is there: on a busy machine that takes longer than its 80 ms.
    for (
      const start = performance.now();
      performance.now() - start < 5000 && !seen.at(-1)?.startsWith('rgb(26, 27, 34)');
    ) {
      const look = `${root.style.color} on ${root.style.backgroundColor}`;
      if (seen.at(-1) !== look) {
        seen.push(look);
      }
      await new Promise(requestAnimationFrame);
    }
    return seen;
  });
  expect(seen.at(-1)).toBe('rgb(26, 27, 34) on rgb(255, 255, 255)');
  expect(seen.filter((look) => look.includes('rgb(16, 17, 20)'))).toEqual([]);
});

test('defaults of a theme come and go with it, and an option of the page counts more', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, themes, dark } = window.harness;
    const filled = { ...dark, defaults: { candles: { hollow: false }, grid: false as const } };
    const looks = themes({ available: { dark, filled }, initial: 'dark' });
    window.chart = mount({ bare: true, chart: { modules: [looks] } });
    const { modules } = window.chart.chart as unknown as { modules: { themes: { use(name: string): Promise<void> } } };
    window.use = (name) => modules.themes.use(name).then(() => 'done', String);
  });
  const [up, grid] = ['#75bbff', '#22232a'];
  await expect.poll(() => colored(page, up)).toBeGreaterThan(100);
  const outlines = await colored(page, up);
  expect(await colored(page, grid)).toBeGreaterThan(100);
  await page.evaluate(() => window.use('filled'));
  await expect.poll(() => colored(page, up)).toBeGreaterThan(outlines * 1.5);
  expect(await colored(page, grid)).toBe(0);
  const update = (candles?: { hollow?: boolean }) =>
    page.evaluate((candles) => window.chart.chart.update({ candles }), candles);
  await update({ hollow: true });
  await expect.poll(() => colored(page, up)).toBe(outlines);
  // Now the page has no opinion any more. Equal to the usual one, but the theme says otherwise.
  await update({});
  await expect.poll(() => colored(page, up)).toBeGreaterThan(outlines * 1.5);
  await page.evaluate(() => window.use('dark'));
  await expect.poll(() => colored(page, up)).toBe(outlines);
});

test('applyTheme: an element of the page has the colors of the chart, until it is stopped or the chart is gone', async ({
  page,
}) => {
  await mountLooks(page);
  const seen = await page.evaluate(async () => {
    const { chart } = window.chart;
    const [one, two] = [document.createElement('div'), document.createElement('div')];
    one.style.setProperty('--mine', '1');
    const read = (element: HTMLElement) =>
      ['background', 'text', 'up', 'popover']
        .map((name) => element.style.getPropertyValue(`--candlespan-${name}`))
        .join(' ');
    const seen: Record<string, unknown> = {};
    const stop = chart.applyTheme(one);
    const again = chart.applyTheme(one);
    chart.applyTheme(two);
    seen.dark = read(one);
    const swap = window.use('light');
    window.bring(window.harness.light);
    await swap;
    seen.light = read(one);
    stop();
    stop();
    seen.once = read(one);
    again();
    seen.stopped = one.style.cssText;
    chart.destroy();
    chart.applyTheme(one);
    seen.destroyed = one.style.cssText + two.style.cssText;
    return seen;
  });
  expect(seen).toEqual({
    dark: 'rgba(16, 17, 20, 1) #f1f1f5 #75bbff rgba(27, 28, 31, 1)',
    light: 'rgba(255, 255, 255, 1) #1a1b22 #175bb6 rgba(255, 255, 255, 1)',
    once: 'rgba(255, 255, 255, 1) #1a1b22 #175bb6 rgba(255, 255, 255, 1)',
    stopped: '--mine: 1;',
    destroyed: '--mine: 1;',
  });
});

test('a theme can be changed while another one still loads, and prices go on', async ({ page }) => {
  await mountLooks(page);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
  const answers = await page.evaluate(async () => {
    const first = window.use('light');
    const last = window.use('dark');
    window.bring(window.harness.light);
    return [await first, await last];
  });
  expect(answers).toEqual(['Theme "light": another theme was chosen', 'done']);
  expect(await background(page)).toBe('rgb(16, 17, 20)');
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
});
