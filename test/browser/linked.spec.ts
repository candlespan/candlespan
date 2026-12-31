// Four charts that share the symbol and the crosshair, with one row above them.
import { expect, test, type Page } from '@playwright/test';
import type { Linked, LinkedApi, LinkedOptions } from '../../src/linked.ts';
import type { AnyModule } from '../../src/module-types.ts';
import type { ChartState, Interval } from '../../src/types.ts';
import { nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    link: Linked;
    heard: string[];
  }
}

const WIDTH = 480;
const HEIGHT = 300;

/** Two in a row, below a header of the page. The first bars of all are of the same days. */
async function mount(page: Page, intervals: Interval[], options: LinkedOptions = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ intervals, options, WIDTH, HEIGHT }) => {
      const { harness } = window;
      const header = document.createElement('header');
      const grid = document.createElement('main');
      grid.style.cssText = `display: grid; grid-template-columns: ${WIDTH}px ${WIDTH}px; gap: 10px`;
      document.body.style.margin = '0';
      document.body.append(header, grid);
      window.link = harness.linked(options);
      window.link.placeRow(header);
      window.heard = [];
      window.charts = intervals.map((interval, i) => {
        const chart = {
          interval,
          onChange: () => void window.heard.push(window.charts.map(({ chart }) => chart.state.symbol).join()),
          modules: [harness.intervalMenu(), harness.chartSettings(), window.link] as AnyModule[],
        };
        const step = interval === '1h' ? 3_600_000 : 86_400_000;
        const made = harness.mount({
          width: WIDTH,
          height: HEIGHT,
          step,
          bars: interval === '1h' ? 100 : 30,
          locale: `en-${['US', 'GB'][i % 2]}`,
          chart,
        });
        grid.append(made.box);
        return made;
      });
    },
    { intervals, options, WIDTH, HEIGHT },
  );
  await expect(page.locator('[data-part=legend]')).toHaveText(intervals.map(() => /\d/));
  await nextFrame(page);
}

const chart = (page: Page, i: number) => page.locator('main > div').nth(i);
const states = (page: Page) =>
  page.evaluate(() => window.charts.map(({ chart: { state } }) => `${state.symbol} ${state.interval}`));
const active = (page: Page) => page.evaluate(() => (window.link.activeChart as ChartState).interval);
const row = (page: Page) => page.locator('header').getByRole('button', { name: 'Settings', exact: true });
/** Pixels in the color of the crosshair, on each chart. */
const crossed = (page: Page) =>
  page.evaluate(() => window.charts.map(({ canvas }) => window.harness.count(canvas('overlay'), '#0000ff')));

test('a new symbol goes to all, every page hears of it once, and a chart that shares the interval gets that too', async ({
  page,
}) => {
  await mount(page, ['1h', '1D', '1D']);
  await page.evaluate(() => {
    window.heard.length = 0;
    window.link.set({ symbol: 'MSFT' });
  });
  expect(await states(page)).toEqual(['MSFT 1h', 'MSFT 1D', 'MSFT 1D']);
  const heard = await page.evaluate(() => window.heard);
  expect(new Set(heard)).toEqual(new Set(['MSFT,MSFT,MSFT']));
  await expect(page.locator('[data-part=legend]')).toHaveText([/\d/, /\d/, /\d/]);
  await page.evaluate(() => window.charts[2]!.chart.update({ symbol: 'TSLA' }));
  expect(await states(page)).toEqual(['TSLA 1h', 'TSLA 1D', 'TSLA 1D']);
});

test('a press in a chart moves the frame and the row, and a pointer or Tab that passes does not', async ({ page }) => {
  await mount(page, ['1h', '1D']);
  const frame = page.locator('[data-part=frame]:visible');
  await expect(frame).toHaveCount(1);
  await expect(chart(page, 0).locator('[data-part=frame]:visible')).toHaveCount(1);
  await expect(row(page)).toHaveCount(1);
  await expect(page.locator('main').getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);

  await chart(page, 1).hover({ position: { x: 200, y: 150 } });
  await chart(page, 1).locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Shift');
  await nextFrame(page);
  expect(await active(page)).toBe('1h');

  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => active(page)).toBe('1D');
  await expect(chart(page, 1).locator('[data-part=frame]:visible')).toHaveCount(1);
  await expect(frame).toHaveCount(1);

  await chart(page, 0).click({ position: { x: 200, y: 150 } });
  expect(await active(page)).toBe('1h');
  // The form of the row opens beside the chart that has the frame, and what is pressed in it belongs to that chart.
  await row(page).click();
  await expect(chart(page, 0).locator('[data-part=settings]')).toBeVisible();
  await chart(page, 0).getByRole('group', { name: 'Linked charts' }).getByRole('switch', { name: 'Symbol' }).click();
  await page.evaluate(() => window.charts[0]!.chart.update({ symbol: 'MSFT' }));
  expect(await states(page)).toEqual(['MSFT 1h', 'AAPL 1D']);
});

test('the crosshair stands in the others too, with a price only for the same symbol', async ({ page }) => {
  await mount(page, ['1h', '1D', '1D']);
  await page.evaluate(() => {
    (window.charts[2]!.chart.modules as unknown as { linked: LinkedApi }).linked.set({ symbol: false });
    const { feed } = window.charts[2]!;
    Object.assign(feed.info, { id: 'MSFT', name: 'MSFT' });
    feed.pages = [window.harness.generateBars(30, { step: 86_400_000 })];
    window.charts[2]!.chart.update({ symbol: 'MSFT' });
  });
  await expect(page.locator('[data-part=legend]').nth(2)).toContainText('MSFT');
  await nextFrame(page);
  expect(await crossed(page)).toEqual([0, 0, 0]);
  // By the time axis of the hours, that lies in the last days of the others.
  // The chart with the fewest has the line of the time alone. Not every price of the first one is in the range of the second.
  const withPrice = [false, false, false];
  for (let y = 60; y <= 240; y += 20) {
    await chart(page, 0).hover({ position: { x: 200, y } });
    await expect.poll(async () => (await crossed(page)).every((count) => count > 50)).toBe(true);
    const counts = await crossed(page);
    counts.forEach((count, i) => (withPrice[i] ||= count > 1.3 * Math.min(...counts)));
  }
  expect(withPrice).toEqual([true, true, false]);

  await page.mouse.move(5, 700);
  await expect.poll(() => crossed(page)).toEqual([0, 0, 0]);
});

test('one chart alone has no frame, and the row goes back to the charts', async ({ page }) => {
  await mount(page, ['1h', '1D']);
  await page.evaluate(() => window.link.placeRow(null));
  await expect(row(page)).toHaveCount(0);
  await expect(page.locator('main').getByRole('button', { name: 'Settings', exact: true })).toHaveCount(2);
  await page.evaluate(() => window.charts[0]!.chart.destroy());
  expect(await active(page)).toBe('1D');
  await expect(page.locator('[data-part=frame]:visible')).toHaveCount(0);
});

test('two modules of your own: when one leaves, the frame and the row of the other one stay', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const modules = ['a', 'b'].map((name): AnyModule => {
      const header = document.createElement('header');
      header.id = name;
      document.body.append(header);
      const attach: AnyModule['attach'] = ({ link }) => {
        const { mark, placeRow } = link(harness.links);
        mark(true);
        placeRow(header);
      };
      return { name, attach };
    });
    const settings = harness.chartSettings() as AnyModule;
    window.chart = harness.mount({ chart: { modules: [...modules, settings] } });
    Object.assign(window, { leave: () => window.chart.chart.update({ modules: [modules[0]!, settings] }) });
  });
  const settings = { name: 'Settings', exact: true };
  await expect(page.locator('#b').getByRole('button', settings)).toBeVisible();
  await page.evaluate(() => (window as unknown as { leave(): void }).leave());
  await expect(page.locator('#a').getByRole('button', settings)).toBeVisible();
  await expect(page.locator('[data-part=frame]')).toBeVisible();
  await page.evaluate(() => window.chart.chart.destroy());
  await expect(page.locator('[data-part=row-place]')).toHaveCount(0);
});
