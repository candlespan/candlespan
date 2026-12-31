// A trader who has scrolled back keeps the place while a changed datafeed loads behind the picture.
import { expect, test, type Page } from '@playwright/test';
import type { View } from '../../src/scale/view.ts';
import type { Bar } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { control, expectCandles, mount } from './chart-setup.ts';
import { shown } from './input-setup.ts';

/** Four pages of a thousand bars, and a feed in window.next with the same ones. */
async function pagedBack(page: Page, average: boolean): Promise<void> {
  const bars = generateBars(4000, { step: 86_400_000 });
  const pages = [3, 2, 1, 0].map((i) => bars.slice(i * 1000, (i + 1) * 1000));
  await mount(page, { pages });
  await expectCandles(page);
  await page.evaluate(
    ({ pages, average }) => {
      const { chart, harness } = window;
      const next = (window.next = new harness.FakeDatafeed());
      next.info = { ...next.info, name: 'Next' };
      next.pages = pages;
      const initial = [{ id: 'ema' as const, inputs: { length: 125 } }];
      if (average) {
        chart.chart.update({ modules: [harness.indicators({ available: [harness.ema], initial, controls: false })] });
      }
    },
    { pages, average },
  );
}

for (const [name, average] of [
  ['three pages', false],
  // It needs a page of its own before the first visible bar.
  ['three pages with an average of 125 bars', true],
] as const) {
  test(`scrolled back ${name}, a new datafeed: the same bars at the same places, and "Not live" only until they are replaced`, async ({
    page,
  }) => {
    await pagedBack(page, average);
    for (let i = 0; i < 3; i++) {
      await control(page, 'panBy', 900 * 8, 0);
    }
    await control(page, 'zoomBy', 300, 1.3);
    const { before, frames, after } = await page.evaluate(async () => {
      const { chart, box, canvas } = window.chart;
      const { harness, next } = window;
      const { viewState, loader, picture } = chart as unknown as {
        viewState: { shown: View };
        loader: { bars: Bar[] };
        picture: { layout: { width: number } };
      };
      const frame = () => new Promise(requestAnimationFrame);
      const places = () => {
        const [{ shown }, { bars }, { width }] = [viewState, loader, picture.layout];
        const { from, to } = harness.visibleRange(shown, width, bars.length)!;
        return bars.slice(from, to + 1).map(({ time }, i) => {
          const x = harness.xOfIndex(shown, width, bars.length, from + i);
          return `${new Date(time).toISOString().slice(0, 10)} at ${x.toFixed(3)}`;
        });
      };
      // The candles with their heights and the line too, from the pixels.
      const look = () => ({ places: places(), picture: canvas('base').toDataURL() });
      const before = look();
      const frames: string[] = [];
      const sample = () => {
        const name = box.querySelector('[data-part=legend]')!.textContent!.startsWith('Next') ? 'new' : 'old';
        const same = JSON.stringify(look()) === JSON.stringify(before) ? '' : ', another picture';
        const seen = `${name}, ${box.querySelector('[role=status]')!.textContent}${same}`;
        if (frames.at(-1) !== seen) {
          frames.push(seen);
        }
      };
      // Some frames for every page.
      const { getBars } = next;
      next.getBars = async (request, signal) => {
        for (let i = 0; i < 3; i++) {
          await frame();
        }
        return getBars.call(next, request, signal);
      };
      chart.update({ datafeed: next });
      while (!chart.state.live) {
        sample();
        await frame();
      }
      // Long enough for one more page.
      for (let i = 0; i < 9; i++) {
        sample();
        await frame();
      }
      return { before, frames, after: look() };
    });
    expect(before.places.length).toBeGreaterThan(50);
    // In the third page from the end.
    expect(before.places.at(-1)! < new Date(Date.UTC(2026, 0, 2000)).toISOString()).toBe(true);
    expect(frames).toEqual(['old, Not live', 'new, ']);
    expect(after).toEqual(before);
  });
}

test('at the last bar nothing waits', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const drawn = await page.evaluate(async () => {
    const { chart, box } = window.chart;
    const next = new window.harness.FakeDatafeed();
    next.info = { ...next.info, name: 'Next' };
    // Fewer than there are in view.
    const latest = window.harness.generateBars(120, { step: 86_400_000 }).slice(-50);
    let drawn: string | undefined;
    next.getBars = ({ before }) => {
      if (before === undefined) {
        return Promise.resolve(latest);
      }
      drawn ??= `${box.querySelector('[data-part=legend]')!.textContent} ${box.querySelector('[role=status]')!.textContent}`;
      return new Promise(() => {});
    };
    chart.update({ datafeed: next });
    while (drawn === undefined) {
      await new Promise(requestAnimationFrame);
    }
    return drawn;
  });
  // The new bars were there before the chart asked for the first older page, which never comes.
  expect(drawn).toMatch(/^Next · 1D .*\d $/);
  expect((await shown(page)).rightOffset).toBe(5);
});
