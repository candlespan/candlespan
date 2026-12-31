// The rows of indicators under the prices: one line, and a list behind the button at its end.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectCandles,
  more,
  moreList,
  mount,
  nextFrame,
  open,
  openList,
  overRow,
  pressAt,
  pressAtClock,
} from './chart-setup.ts';
import { giveFinger, resize } from './finger-setup.ts';
import { button, chartRoot, form, mountIndicators, saved } from './indicators-setup.ts';
import { layout, shown } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const EIGHT = [5, 10, 20, 30, 50, 100, 150, 200].map((length) => ({ id: 'sma', inputs: { length } }));

/** The labels of the rows that can be seen, and where the line and the button are in the chart. */
const line = (page: Page) =>
  page.evaluate(() => {
    const { box, canvas } = window.chart;
    const chart = canvas('base').getBoundingClientRect();
    const rows = [...box.querySelectorAll<HTMLElement>('[data-part=legend-row]')].filter((row) => row.offsetHeight);
    const more = box.querySelector<HTMLElement>('[data-part=legend-more]')!;
    const places = [...rows, ...(more.offsetHeight ? [more] : [])].map((each) => each.getBoundingClientRect());
    return {
      labels: rows.map((row) => row.firstElementChild!.textContent),
      more: more.textContent,
      tops: [...new Set(rows.map((row) => row.getBoundingClientRect().top - chart.top))],
      right: Math.max(...places.map(({ right }) => right)) - chart.left,
      overlaps: places.some(({ left }, i) => i > 0 && left < places[i - 1]!.right),
    };
  });

const tick = (page: Page, close: number) =>
  page.evaluate((close) => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, high: 1000, low: 1, close });
  }, close);

test('eight averages: one line below the prices at every width, and the button counts the others', async ({ page }) => {
  await mountIndicators(page, EIGHT, { width: 1200, height: 400 });
  let before = 9;
  for (const width of [1200, 800, 390, 320, 200]) {
    await resize(page, width, 400);
    const { labels, more, tops, right, overlaps } = await line(page);
    expect(labels).toEqual(EIGHT.slice(0, labels.length).map(({ inputs }) => `SMA ${inputs.length}`));
    expect(more).toBe(labels.length < 8 ? `+${8 - labels.length}` : '');
    expect(labels.length).toBeLessThanOrEqual(before);
    before = labels.length;
    expect(tops.length).toBeLessThanOrEqual(1);
    expect(overlaps).toBe(false);
    expect(right).toBeLessThanOrEqual((await layout(page)).width);
  }
  expect(before).toBeLessThan(3);
  await resize(page, 1200, 400);
  expect((await line(page)).labels.length).toBeGreaterThan(3);
});

test('the line is as high with one row as with eight, and a value with more digits moves nothing below it', async ({
  page,
}) => {
  const height = () => page.evaluate(() => window.pins[0]!.seen.legendHeight);
  const mountPinned = async (count: number) => {
    await open(page);
    await page.evaluate(
      (initial) => {
        const { mount, indicators, sma, pinned } = window.harness;
        window.pins = [pinned(105)];
        window.chart = mount({
          width: 500,
          height: 340,
          chart: { modules: [indicators({ available: [sma], initial: initial as never }), ...window.pins] },
        });
      },
      EIGHT.slice(0, count),
    );
    await expect(page.locator('[data-part=legend-row]').last()).toContainText('SMA');
    await nextFrame(page);
    return height();
  };
  const one = await mountPinned(1);
  expect(await mountPinned(8)).toBe(one);
  await tick(page, 990);
  await nextFrame(page);
  expect(await height()).toBe(one);
});

test('under a mouse, rows that fit have their buttons in them, in place of the value, and nothing moves', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }], { width: 800 });
  await expect(more(page)).toBeHidden();
  const row = (label: string) => page.locator('[data-part=legend-row]', { hasText: label });
  const places = async () => [await row('SMA 20').boundingBox(), await row('EMA 20').boundingBox()];
  const [settings, remove] = [button(page, 'Settings of SMA 20'), button(page, 'Remove SMA 20')];
  const value = row('SMA 20').getByText(/^\d+\.\d\d$/);
  // It fades with the box around it.
  const seen = (part: Locator) =>
    part.evaluate((each) => {
      let opacity = 1;
      for (let at: Element | null = each; at; at = at.parentElement) {
        opacity *= +getComputedStyle(at).opacity;
      }
      return opacity;
    });
  await page.mouse.move(400, 300);
  const before = await places();
  expect([await seen(value), await seen(settings)]).toEqual([1, 0]);
  await overRow(page, 'SMA 20');
  await expect.poll(() => seen(settings)).toBe(1);
  expect(await seen(value)).toBe(0);
  expect(await places()).toEqual(before);
  const [box, last] = [before[0]!, (await remove.boundingBox())!];
  expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
  await page.mouse.move(400, 300);
  await expect.poll(() => seen(settings)).toBe(0);
  expect(await seen(value)).toBe(1);
  // The keyboard shows them too.
  await settings.focus();
  await expect.poll(() => seen(settings)).toBe(1);
  expect(await seen(value)).toBe(0);
  await overRow(page, 'SMA 20');
  await remove.click();
  expect(await saved(page)).toEqual(['ema 20']);
});

test('the button goes when all rows fit, with its list or when the chart gets wider. The chart has the focus then', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }], { width: 240 });
  await openList(page);
  await button(page, 'Remove SMA 20').last().click();
  await page.keyboard.press('Escape');
  await expect(more(page)).toBeHidden();
  await expect(chartRoot(page)).toBeFocused();

  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }], { width: 240 });
  await more(page).focus();
  await resize(page, 800, 400);
  await expect(more(page)).toBeHidden();
  await expect(chartRoot(page)).toBeFocused();
});

test('the list is as wide as its rows, without a scrollbar below them', async ({ page }) => {
  await mountIndicators(page, EIGHT, { width: 390 });
  await openList(page);
  expect(await moreList(page).evaluate((list) => list.scrollWidth - list.clientWidth)).toBe(0);
});

test('the list has every row with its newest value, stays over a new price, and closes with Escape, the button and a press outside', async ({
  page,
}) => {
  await mountIndicators(page, EIGHT, { width: 390, height: 500 });
  const rows = () => moreList(page).locator('[data-part=legend-item]').allTextContents();
  await openList(page);
  await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(moreList(page)).toHaveAccessibleName('On chart: 8');
  await expect(moreList(page)).toBeFocused();
  const before = await rows();
  // The longest have no value yet: there are fewer bars.
  expect(before).toEqual(
    EIGHT.map(({ inputs }) => expect.stringMatching(new RegExp(`^SMA ${inputs.length}(\\d+\\.\\d\\d|–)$`))),
  );
  await tick(page, 500);
  await nextFrame(page);
  expect((await rows())[0]).not.toBe(before[0]);

  // The page does not hear of the key, which could close a dialog around the chart.
  await page.evaluate(() => {
    Object.assign(window, { escapes: 0 });
    addEventListener('keydown', () => void (window as unknown as { escapes: number }).escapes++);
  });
  await page.keyboard.press('Escape');
  await expect(moreList(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { escapes: number }).escapes)).toBe(0);

  await more(page).click();
  await expect(moreList(page)).toHaveCount(1);
  await pressAt(page, 1_000_000);
  await more(page).click();
  await expect(moreList(page)).toHaveCount(0);
  await pressAt(page, 2_000_000);
  await more(page).click();
  await page.mouse.click(350, 480);
  await expect(moreList(page)).toHaveCount(0);
  await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
});

test('Remove leaves the list open with the focus in it, and the last one closes it. Settings take its place', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }], { width: 200 });
  await openList(page);
  await button(page, 'Settings of EMA 20').focus();
  await page.keyboard.press('Enter');
  await expect(moreList(page)).toHaveCount(0);
  await expect(form(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(more(page)).toBeFocused();

  await openList(page);
  await button(page, 'Remove SMA 20').focus();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(moreList(page)).toBeFocused();
  expect(await saved(page)).toEqual(['ema 20']);
  // It would fit into the line now. The button stays with its list.
  await expect(more(page)).toBeVisible();
  await moreList(page).getByRole('button', { name: 'Remove EMA 20' }).focus();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(moreList(page)).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a press, a drag and the wheel on the list do nothing to the chart, and those on the text of the line do', async ({
  page,
}) => {
  await mountIndicators(page, EIGHT, { width: 800, height: 200 });
  const { x, y } = (await page.locator('[data-part=legend-row]').first().boundingBox())!;
  const view = async () => {
    const { barWidth, rightOffset } = await shown(page);
    return { barWidth, rightOffset };
  };
  const before = await view();
  await openList(page);
  const box = (await moreList(page).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.wheel(0, 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 40, { steps: 4 });
  await page.mouse.up();
  expect(await view()).toEqual(before);
  await page.keyboard.press('Escape');
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.down();
  await page.mouse.move(x + 65, y + 5, { steps: 4 });
  await page.mouse.up();
  expect(await view()).not.toEqual(before);
});

for (const height of [340, 260, 240]) {
  test(`${height} px high: the list is inside of the chart, and every row can be reached`, async ({ page }) => {
    await mountIndicators(page, EIGHT, { width: 390, height });
    await openList(page);
    const [chart, list] = [(await chartRoot(page).boundingBox())!, (await moreList(page).boundingBox())!];
    expect(list.y).toBeGreaterThanOrEqual(chart.y);
    expect(list.y + list.height).toBeLessThanOrEqual(chart.y + chart.height);
    await button(page, 'Remove SMA 200').click();
    await expect.poll(() => page.evaluate(() => window.api.active.length)).toBe(7);
  });
}

test('an indicator that fails says so on a line of its own, and is spoken once', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, indicators, defineIndicator, sma, ema } = window.harness;
    const calculate: typeof sma.calculate = (...args) => {
      if (args[0].at(-1)!.close > 110) {
        throw new Error('boom');
      }
      return sma.calculate(...args);
    };
    const shaky = defineIndicator({ ...sma, id: 'shaky', name: 'Shaky', calculate });
    const module = indicators({
      available: [sma, shaky, ema],
      initial: [{ id: 'sma' }, { id: 'shaky' }, { id: 'ema' }],
    });
    window.chart = mount({ width: 200, height: 400, chart: { modules: [module] } });
  });
  await expect(more(page)).toHaveAccessibleName('On chart: 3');
  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    for (const region of window.chart.box.querySelectorAll('[role=status], [aria-live]')) {
      new MutationObserver(() => region.textContent && spoken.push(region.textContent)).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  });
  for (const close of [100, 111, 112]) {
    await tick(page, close);
    await nextFrame(page);
  }
  const failed = page.locator('[data-part=legend-row]').filter({ hasText: 'Shaky: error' });
  await expect(failed).toBeVisible();
  expect(await failed.evaluate((row) => row.closest('[data-part=legend-line]'))).toBeNull();
  await expect(more(page)).toHaveAccessibleName('On chart: 2');
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(['Shaky: error']);
});

test.describe('a finger', () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ page, browserName }) => giveFinger(page, browserName));

  test('the button is 32 px high in a line of 22, and those in the list too', async ({ page }) => {
    await mountIndicators(page, EIGHT, { width: 390, height: 500 });
    expect((await more(page).boundingBox())!.height).toBe(32);
    expect((await page.locator('[data-part=legend-line]').boundingBox())!.height).toBe(22);
    await more(page).tap();
    expect((await button(page, 'Remove SMA 5').boundingBox())!.height).toBeGreaterThanOrEqual(32);
  });

  test('a double tap opens the list, and presses nothing in it', async ({ page }) => {
    await mountIndicators(page, EIGHT, { width: 390, height: 400 });
    // However slow this machine is: both presses came before the first one had opened anything.
    await pressAtClock(page, await page.evaluate(() => performance.now()));
    const { x, y } = (await more(page).boundingBox())!;
    await page.touchscreen.tap(x + 10, y + 16);
    await page.touchscreen.tap(x + 10, y + 16);
    await nextFrame(page);
    await expect(moreList(page)).toBeVisible();
    expect(await saved(page)).toEqual([]);
  });
});

test('on paper the texts have no shadow: in a PDF that of a price is a box over the word before it', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  const shadows = await page.evaluate(() => {
    const shadow = () => getComputedStyle(window.chart.box.querySelector('[data-part=legend]')!).textShadow;
    const before = shadow();
    dispatchEvent(new Event('beforeprint'));
    const printed = shadow();
    dispatchEvent(new Event('afterprint'));
    return { printed, hasOne: before !== 'none', isBack: shadow() === before };
  });
  expect(shadows).toEqual({ printed: 'none', hasOne: true, isBack: true });
});
