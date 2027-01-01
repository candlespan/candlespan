// The first examples of the documents, taken as they stand there: what somebody has after pasting them into a new project.
import { expect, type Page } from '@playwright/test';
import type { Type } from '@angular/core';
import { fakeBinance } from '../examples-binance.ts';
import { aliases } from '../../build/packages.ts';
import { documents, samplesOf } from '../helpers/documents.ts';
import type {} from './angular-page.ts';
import { nextFrame } from './chart-setup.ts';
import { trackActive } from './modules-setup.ts';
import { onEachReact, open, test } from './react-setup.ts';
import { serve } from './samples-setup.ts';
import type {} from './svelte-page.ts';
import type {} from './vue-page.ts';

const samplesIn = (path: string, language: string) =>
  samplesOf(documents.find((each) => each.path === path)!).filter((each) => each.language === language);
const [html] = samplesIn('README.md', 'html');
const [main] = samplesIn('README.md', 'ts');
const [plain, ownBars, realPlain] = samplesIn('docs/javascript.md', 'html');
const [madeUp, real] = samplesIn('docs/react.md', 'tsx');
const [madeUpVue, realVue] = samplesIn('docs/vue.md', 'vue');
const [madeUpSvelte, realSvelte] = samplesIn('docs/svelte.md', 'svelte');
const [madeUpAngular, realAngular] = samplesIn('docs/angular.md', 'ts');

const legend = (page: Page) => page.locator('[data-part=legend]');
/** Of the last bar, as the legend says it. */
const close = async (page: Page) => /Close\s*([\d.,]+)/.exec(await legend(page).innerText())?.[1];

/** How many colors the picture of the candles has. An empty one has one, and rising and falling candles make at least three. */
const colors = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-layer=base]')!;
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')!;
    copy.drawImage(canvas, 0, 0);
    return new Set(new Uint32Array(copy.getImageData(0, 0, canvas.width, canvas.height).data.buffer)).size;
  });

// A machine that stood still for more than 5 seconds has slept for the chart, and it asks again before it is live.
const soon = { timeout: 30_000 };

async function expectLiveCandles(page: Page): Promise<void> {
  await expect(legend(page)).toContainText(/Close\s*\d/, soon);
  await nextFrame(page);
  expect(await colors(page)).toBeGreaterThan(2);
  const first = await close(page);
  await expect.poll(() => close(page), soon).not.toBe(first);
  await expect(legend(page)).not.toContainText('Not live', soon);
}

/** Shows the default export in Strict Mode, as the main.tsx of a new project does. Returns what takes it away. */
async function show(page: Page, url: string): Promise<() => Promise<void>> {
  const app = await page.evaluateHandle(async (url) => {
    const { default: App } = (await import(url)) as { default: () => React.ReactElement };
    const { StrictMode, createElement, mountTree } = window.react;
    return mountTree(createElement(StrictMode, null, createElement(App)), { charts: 0 });
  }, url);
  return () => app.evaluate(({ unmount }) => unmount());
}

test('README: index.html and main.ts of the quick start show candles, and the last bar moves', async ({ page }) => {
  const url = await serve(page, main!);
  await page.route('**/src/main.ts', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: `import '${url}'` }),
  );
  await page.route('**/first.html', (route) => route.fulfill({ contentType: 'text/html', body: html!.code }));
  await page.goto('/first.html');
  await expectLiveCandles(page);
});

/** Opens a page of the guide. Our files on the CDN are those of this repository. */
async function openPlain(page: Page, code: string): Promise<void> {
  await page.route('https://cdn.jsdelivr.net/**', (route) => {
    const [, name, file] = /npm\/(@candlespan\/[\w-]+)@[\d.]+\/(.+)$/.exec(route.request().url())!;
    const entry = `${name}/${file!.replace(/^dist\/|\.js$/g, '')}`.replace(/\/index$/, '');
    const path = file!.startsWith('examples/')
      ? `/${file}`
      : aliases('/').reduce((path, { find, replacement }) => path.replace(find, replacement), entry);
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `export * from '${new URL(path, page.url())}'`,
    });
  });
  await page.route('**/plain.html', (route) => route.fulfill({ contentType: 'text/html', body: code }));
  await page.goto('/plain.html');
}

test('JavaScript: the first page shows candles without a build, and the last bar moves', async ({ page }) => {
  await openPlain(page, plain!.code);
  await expectLiveCandles(page);
});

test('JavaScript: the page with bars of its own shows them and their volume', async ({ page }) => {
  await openPlain(page, ownBars!.code);
  await expect(legend(page)).toContainText(/Close\s*110\.00/, soon);
  await expect(page.locator('[data-part=legend-row]')).toContainText('1.5K');
  // They are old, and nobody may take the last one for the price of now.
  await expect(page.locator('[data-part=stale]')).toHaveText('Not live');
});

test('JavaScript: with the datafeed that the package brings, the first page shows real prices', async ({ page }) => {
  await fakeBinance(page);
  await openPlain(
    page,
    plain!.code.replace(/<script.*<\/script>\n/s, () => realPlain!.code),
  );
  await expect(legend(page)).toContainText('BTCUSDT', soon);
  await expect.poll(() => close(page), soon).toBe('60,000.00');
});

onEachReact((version) => {
  test('React: the first App.tsx shows candles, the last bar moves, and nothing is left when it goes', async ({
    page,
  }) => {
    await trackActive(page);
    await open(page, version);
    const url = await serve(page, madeUp!);
    // Intervals only: React itself leaves a listener on the document.
    const active = () => page.evaluate(() => [...window.active].filter((each) => typeof each === 'number').length);
    const before = await active();
    const unmount = await show(page, url);
    await expectLiveCandles(page);
    expect(await active()).toBeGreaterThan(before);
    // Strict Mode has made two charts, so two subscriptions have to end.
    await unmount();
    expect(await active()).toBe(before);
  });
});

test('React: with the datafeed that the package brings, the same page shows real prices', async ({ page }) => {
  await fakeBinance(page);
  await open(page, 19);
  await show(page, await serve(page, real!));
  await expect(legend(page)).toContainText('BTCUSDT', soon);
  await expect.poll(() => close(page), soon).toBe('60,000.00');
  await expect(legend(page)).not.toContainText('Not live', soon);
});

async function openVue(page: Page): Promise<void> {
  await page.goto('/test/browser/vue.html');
  await page.waitForFunction(() => window.vue);
}

/** Shows a component of Vue, as the main.ts of a new project does. Returns what takes it away. */
async function showVue(page: Page, url: string): Promise<() => Promise<void>> {
  const app = await page.evaluateHandle(async (url) => {
    const { default: App } = (await import(url)) as { default: Parameters<typeof window.vue.createApp>[0] };
    const app = window.vue.createApp(App);
    app.mount(document.body.appendChild(document.createElement('div')));
    return { unmount: () => app.unmount() };
  }, url);
  return () => app.evaluate(({ unmount }) => unmount());
}

test('Vue: the first App.vue shows candles, the last bar moves, and nothing is left when it goes', async ({ page }) => {
  await trackActive(page);
  await openVue(page);
  const active = () => page.evaluate(() => window.active.size);
  const before = await active();
  const unmount = await showVue(page, await serve(page, madeUpVue!));
  await expectLiveCandles(page);
  expect(await active()).toBeGreaterThan(before);
  await unmount();
  expect(await active()).toBe(before);
});

test('Vue: with the datafeed that the package brings, the same page shows real prices', async ({ page }) => {
  await fakeBinance(page);
  await openVue(page);
  await showVue(page, await serve(page, realVue!));
  await expect(legend(page)).toContainText('BTCUSDT', soon);
  await expect.poll(() => close(page), soon).toBe('60,000.00');
});

async function openSvelte(page: Page): Promise<void> {
  await page.goto('/test/browser/svelte.html');
  await page.waitForFunction(() => window.svelte);
}

/** Shows a component of Svelte, as the main.ts of a new project does. Returns what takes it away. */
async function showSvelte(page: Page, url: string): Promise<() => Promise<void>> {
  const app = await page.evaluateHandle(async (url) => {
    const { default: App } = (await import(url)) as { default: Parameters<typeof window.svelte.render>[0] };
    const app = window.svelte.render(App, { target: document.body });
    return { unmount: () => window.svelte.unmount(app) };
  }, url);
  return () => app.evaluate(({ unmount }) => unmount());
}

test('Svelte: the first App.svelte shows candles, the last bar moves, and nothing is left when it goes', async ({
  page,
}) => {
  await trackActive(page);
  await openSvelte(page);
  const active = () => page.evaluate(() => window.active.size);
  const before = await active();
  const unmount = await showSvelte(page, await serve(page, madeUpSvelte!));
  await expectLiveCandles(page);
  expect(await active()).toBeGreaterThan(before);
  await unmount();
  expect(await active()).toBe(before);
});

test('Svelte: with the datafeed that the package brings, the same page shows real prices', async ({ page }) => {
  await fakeBinance(page);
  await openSvelte(page);
  await showSvelte(page, await serve(page, realSvelte!));
  await expect(legend(page)).toContainText('BTCUSDT', soon);
  await expect.poll(() => close(page), soon).toBe('60,000.00');
});

async function openAngular(page: Page): Promise<void> {
  await page.goto('/test/browser/angular.html');
  await page.waitForFunction(() => window.angular);
}

/** Shows a component of Angular, as the main.ts of a new project does. Returns what takes it away. */
async function showAngular(page: Page, url: string): Promise<() => Promise<void>> {
  const app = await page.evaluateHandle(async (url) => {
    const { App } = (await import(url)) as { App: Type<unknown> };
    return window.angular.start(App);
  }, url);
  return () => app.evaluate(({ end }) => end());
}

test('Angular: the first app.ts shows candles, the last bar moves, and nothing is left when it goes', async ({
  page,
}) => {
  await trackActive(page);
  await openAngular(page);
  const url = await serve(page, madeUpAngular!);
  const active = () => page.evaluate(() => window.active.size);
  const before = await active();
  const unmount = await showAngular(page, url);
  await expectLiveCandles(page);
  expect(await active()).toBeGreaterThan(before);
  await unmount();
  expect(await active()).toBe(before);
});

test('Angular: with the datafeed that the package brings, the same page shows real prices', async ({ page }) => {
  await fakeBinance(page);
  await openAngular(page);
  await showAngular(page, await serve(page, realAngular!));
  await expect(legend(page)).toContainText('BTCUSDT', soon);
  await expect.poll(() => close(page), soon).toBe('60,000.00');
});
