// Names from the datafeed with letters or control characters that are written from right to left.
import { expect, test, type Page } from '@playwright/test';
import { expectCandles, mount, nextFrame } from './chart-setup.ts';

/** The text of the legend as it stands on the screen, line by line and from left to right. */
const onScreen = (page: Page) =>
  page.evaluate(() => {
    const legend = window.chart.box.querySelector('[data-part=legend]')!;
    const walker = document.createTreeWalker(legend, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) {
      texts.push(walker.currentNode as Text);
    }
    const range = document.createRange();
    const glyphs = texts
      .flatMap((text) => [...text.data].map((glyph, i) => ({ text, glyph, i })))
      .map(({ text, glyph, i }) => {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const { left, top, width } = range.getBoundingClientRect();
        return { glyph, left, top: Math.round(top), width };
      });
    return glyphs
      .filter(({ width }) => width > 0)
      .sort((a, b) => a.top - b.top || a.left - b.left)
      .map(({ glyph }) => glyph)
      .join('');
  });

for (const [what, name] of [
  ['that turns the direction around', '\u202eNEKOT'],
  ['that first ends an isolation', '\u2069\u202eNEKOT'],
  ['in Hebrew', '\u05d1\u05e0\u05e7'],
  ['in Arabic', '\u0628\u0646\u0643'],
  ['that goes on in Hebrew in the next line', 'X\n\u05d1\u05e0\u05e7'],
  ['that goes on in Hebrew in the next paragraph', 'X\u2029\u05d1\u05e0\u05e7'],
] as const) {
  test(`a name ${what} leaves the interval and the prices as they are`, async ({ page }) => {
    await mount(page, {
      info: { name },
      chart: { interval: '1m', legend: { time: false } },
      step: 60_000,
      priceOffset: 47_000,
    });
    await expectCandles(page);
    await nextFrame(page);
    const quote = await page.evaluate(() => {
      const { open, high, low, close } = window.harness.generateBars(120, { step: 60_000 }).at(-1)!;
      const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      const prices = Object.entries({ Open: open, High: high, Low: low, Close: close });
      return [
        ' · 1m',
        ...prices.map(([word, price]) => `${word}\u00a0${(price + 47_000).toLocaleString('en-US', digits)}`),
      ].join('  ');
    });
    expect((await onScreen(page)).slice(-quote.length)).toBe(quote);
  });
}

test('any other name stays exactly as it came', async ({ page }) => {
  await mount(page, { info: { name: 'Société Générale – Łódź №1 腾讯' } });
  await expectCandles(page);
  await expect(page.locator('[data-part=legend]')).toHaveText(/^Société Générale – Łódź №1 腾讯 · 1D · Latest · /);
});
