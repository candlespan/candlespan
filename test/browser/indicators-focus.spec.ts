// Where the focus and the page go with the settings of an indicator, and what Enter does in them.
import { expect, test, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import { nextFrame } from './chart-setup.ts';
import {
  button,
  chartRoot,
  field,
  form,
  item,
  menuButton,
  mountIndicators,
  names,
  openForm,
  saved,
  setLook,
} from './indicators-setup.ts';

test('Enter in a field never submits a form of the page around the chart', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await page.evaluate(() => {
    const order = document.createElement('form');
    order.innerHTML = '<input name="quantity"><button>Buy</button>';
    const submits: (string | null | undefined)[] = [];
    Object.assign(window, { submits });
    order.addEventListener('submit', (event) => {
      event.preventDefault();
      submits.push(event.submitter?.textContent);
    });
    document.body.append(order);
    order.append(window.chart.box);
  });
  await nextFrame(page);
  await openForm(page, 'SMA 20');
  await page.keyboard.type('50');
  await page.keyboard.press('Enter');
  for (const name of ['Color', 'Line width']) {
    await field(page, name).focus();
    await page.keyboard.press('Enter');
    if (name === 'Color') {
      await page.keyboard.press('Escape');
    }
  }
  const submits = () => page.evaluate(() => (window as unknown as { submits: string[] }).submits);
  expect(await submits()).toEqual([]);
  expect(await names(page)).toEqual(['SMA 50']);
  // The page's own fields still do.
  await page.locator('[name=quantity]').press('Enter');
  expect(await submits()).toEqual(['Buy']);
});

test('a held Enter presses Close and the button in the legend once', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  const hold = async () => {
    for (let i = 0; i < 5; i++) {
      await page.keyboard.down('Enter');
      await nextFrame(page);
    }
    await page.keyboard.up('Enter');
  };
  await openForm(page, 'SMA 20');
  await button(page, 'Close').focus();
  await hold();
  await expect(form(page)).toHaveCount(0);
  await expect(button(page, 'Settings of SMA 20')).toBeFocused();
  await hold();
  await expect(field(page, 'Length')).toBeFocused();
  // One that begins somewhere else does not press Reset.
  await field(page, 'Length').fill('50');
  await page.keyboard.down('Enter');
  await button(page, 'Reset').focus();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await names(page)).toEqual(['SMA 50']);
  expect(await saved(page)).toEqual(['sma 50']);
});

test('a chart that is higher than the window: the form comes into view, and so does the button when it closes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 340 });
  await mountIndicators(page, [{ id: 'sma' }, { id: 'rsi' }, { id: 'macd' }], { height: 900, width: 828 });
  for (const name of ['RSI 14', 'MACD 12 26 9']) {
    const opener = button(page, `Settings of ${name}`);
    // With the mouse: the focus alone would already scroll the page.
    await opener.evaluate((each) => each.scrollIntoView({ block: 'center' }));
    const row = (await page.getByText(name, { exact: true }).boundingBox())!;
    await page.mouse.move(row.x + 3, row.y + 5);
    await opener.click();
    await expect(form(page)).toBeInViewport();
    await expect(field(page, name === 'RSI 14' ? 'Length' : 'Fast length')).toBeInViewport({ ratio: 1 });
    if (name === 'RSI 14') {
      await expect(form(page)).toBeInViewport({ ratio: 0.99 });
    }
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport({ ratio: 0.99 });
  }
  // Nothing moves when everything is in view already.
  await page.evaluate(() => scrollTo(0, 20));
  await openForm(page, 'SMA 20');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Settings of SMA 20')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(20);
});

test('a line of rows that does not fit any more when the form closes: the chart has the focus, and the page does not go to the hidden button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 340 });
  await mountIndicators(
    page,
    Array.from({ length: 30 }, (_, i) => ({ id: 'sma', inputs: { length: i + 1 } })),
    { height: 1200 },
  );
  await page.evaluate(() => (document.body.style.height = '3000px'));
  await openForm(page, 'SMA 30');
  await page.evaluate(() => {
    window.chart.box.style.height = '70px';
    scrollTo(0, 0);
  });
  await nextFrame(page);
  await page.keyboard.press('Escape');
  await nextFrame(page);
  await expect(chartRoot(page)).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a low chart in a low window: the form is made to fit first, so the page does not move for it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 340 });
  await mountIndicators(page, [{ id: 'macd' }], { height: 260, width: 600 });
  await page.evaluate(() => (document.body.style.height = '3000px'));
  await openForm(page, 'MACD 12 26 9');
  await expect(form(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

/** A dialog of the page that keeps the focus, as Radix does: when it is nowhere after something went, the dialog takes it. */
const trapFocus = (page: Page) =>
  page.evaluate(() => {
    const trap = document.createElement('div');
    trap.tabIndex = -1;
    trap.id = 'trap';
    document.body.append(trap);
    trap.append(window.chart.box);
    new MutationObserver((changes) => {
      if (document.activeElement === document.body && changes.some(({ removedNodes }) => removedNodes.length)) {
        trap.focus();
      }
    }).observe(trap, { childList: true, subtree: true });
  });

test('inside a dialog of the page that keeps the focus, it still goes back to the button', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await trapFocus(page);
  await nextFrame(page);
  await openForm(page, 'SMA 20');
  await page.keyboard.type('50');
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await nextFrame(page);
  await expect(button(page, 'Settings of SMA 50')).toBeFocused();
  // And to the chart when the indicator goes.
  await openForm(page, 'SMA 50');
  await page.evaluate(() => window.api.remove(window.api.active[0]!));
  await nextFrame(page);
  await expect(chartRoot(page)).toBeFocused();
});

test('update({ controls: false }) and the end of the module give the focus to the chart, from the button, the list and the form', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  const places = {
    button: () => menuButton(page).focus(),
    list: async () => {
      await menuButton(page).click();
      await expect(item(page, 'SMA')).toBeFocused();
    },
    form: () => openForm(page, 'SMA 20'),
  };
  for (const go of Object.values(places)) {
    await go();
    await page.evaluate(() => window.api.update({ controls: false }));
    await nextFrame(page);
    await expect(chartRoot(page)).toBeFocused();
    await page.evaluate(() => window.api.update({ controls: true }));
    await nextFrame(page);
  }
  // The same when the whole module goes.
  await menuButton(page).focus();
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(page.locator('[role=group]')).toBeFocused();

  // Somebody who is elsewhere stays there.
  await setLook(page, {});
  const other = await page.evaluateHandle(() => document.body.appendChild(document.createElement('input')));
  await other.focus();
  await page.evaluate(() =>
    (window.chart.chart.modules as unknown as { indicators: IndicatorsApi }).indicators.update({ controls: false }),
  );
  await nextFrame(page);
  expect(await other.evaluate((each) => document.activeElement === each)).toBe(true);
});
