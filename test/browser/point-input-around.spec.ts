// The page around a chart while a module has the input: who gets an Escape, and which press is for something else.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { chartHasFocus } from './hit-list-setup.ts';
import { trackActive } from './modules-setup.ts';
import { click, heard, mountTaker } from './point-input-setup.ts';
import { tap, toucher } from './touch.ts';

declare global {
  interface Window {
    pageKeys: string[]; // that the page has heard of
    second: ReturnType<Window['harness']['mount']>;
    secondTaker: ReturnType<Window['harness']['inputTaker']>;
  }
}

/** A chart with the menu of the indicators and the symbol search in its row, and a module that has the input. */
async function mountAround(page: Page): Promise<void> {
  await mountTaker(page);
  await page.evaluate(() => {
    const { harness, chart, taker } = window;
    const search = async (text: string) => [{ symbol: `X:${text}`, name: text, description: '', exchange: 'X' }];
    const menu = harness.indicators({ available: [harness.sma] });
    chart.chart.update({ modules: [taker, menu, harness.symbolSearch({ search, delay: 0 })] });
    taker.start();
    taker.heard.length = 0;
  });
  await nextFrame(page);
}

const indicators = (page: Page) => page.getByRole('button', { name: 'Indicators' });

async function watchKeys(page: Page) {
  await page.evaluate(() => {
    window.pageKeys = [];
    document.addEventListener('keydown', ({ key }) => window.pageKeys.push(key));
  });
  return () => page.evaluate(() => window.pageKeys.splice(0));
}

/** Something in the row above the chart, which has the focus then. */
async function addToRow(page: Page, html: string, within: 'light' | 'shadow' = 'light'): Promise<void> {
  await page.evaluate(
    ({ html, within }) => {
      const element = document.createElement('div');
      const place = within === 'shadow' ? element.attachShadow({ mode: 'open' }) : element;
      place.innerHTML = html;
      window.chart.chart.update({ modules: [window.taker, window.harness.study('row', { element })] });
      (place.firstElementChild as HTMLElement).focus();
    },
    { html, within },
  );
  await nextFrame(page);
  expect(await chartHasFocus(page)).toBe(false);
}

for (const place of ['the chart', 'the body', 'a field of the page', 'a plain button in the row']) {
  test(`Escape with the focus in ${place}: it ends the input, and the page does not hear of it`, async ({ page }) => {
    await mountTaker(page);
    const keys = await watchKeys(page);
    if (place === 'the chart') {
      await click(page, 300, 200);
    }
    if (place === 'a field of the page') {
      await page.evaluate(() => document.body.appendChild(document.createElement('input')).focus());
    }
    if (place === 'a plain button in the row') {
      await addToRow(page, '<button>Plain</button>');
    }
    await heard(page);
    await page.keyboard.press('Escape');
    expect([await heard(page), await keys()]).toEqual([['cancel escape'], []]);
    await page.keyboard.press('Escape');
    expect(await keys()).toEqual(['Escape']);
  });
}

test('a held Escape ends one thing', async ({ page }) => {
  await mountTaker(page);
  const keys = await watchKeys(page);
  await page.mouse.move(300, 200);
  await page.mouse.down();
  await page.mouse.move(300, 230);
  await heard(page);
  // The second one is a repeated one.
  await page.keyboard.down('Escape');
  await page.keyboard.down('Escape');
  expect([await heard(page), await keys()]).toEqual([['hold cancel escape'], []]);
  await page.keyboard.up('Escape');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await heard(page)).toEqual(['cancel escape']);
});

for (const name of ['the menu of the indicators', 'the list of the symbol search'] as const) {
  const openIt = async (page: Page) => {
    if (name === 'the menu of the indicators') {
      return indicators(page).click();
    }
    await page.getByRole('combobox').click();
    await page.keyboard.type('AB');
  };
  const list = (page: Page) =>
    (name === 'the menu of the indicators' ? page.getByRole('menu') : page.getByRole('option')).first();

  test(`${name} is open: it closes first, with Escape`, async ({ page }) => {
    await mountAround(page);
    await openIt(page);
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    expect(await heard(page)).toEqual([]);
    await click(page, 300, 200);
    if (!(await heard(page)).length) {
      await click(page, 300, 200); // the field of the search still had the focus
    }
    await page.keyboard.press('Escape');
    expect((await heard(page)).at(-1)).toBe('cancel escape');
  });

  test(`${name} is open: it closes first, with a press that sets no point`, async ({ page }) => {
    await mountAround(page);
    await openIt(page);
    await expect(list(page)).toBeVisible();
    await click(page, 300, 200);
    await expect(list(page)).toBeHidden();
    expect([await heard(page), await chartHasFocus(page)]).toEqual([[], true]);
    await click(page, 320, 200);
    expect(await heard(page)).toEqual(['press 320 200']);
  });
}

const FIELDS: Record<string, [html: string, within?: 'shadow']> = {
  'an input': ['<input>'],
  'a select': ['<select><option>One</option></select>'],
  'an element with contenteditable': ['<div contenteditable="true">Text</div>'],
  'an input in a shadow root': ['<input>', 'shadow'],
};

test.describe('fields', () => {
  test.use({ hasTouch: true });

  for (const [name, [html, within]] of Object.entries(FIELDS)) {
    for (const pointer of ['mouse', 'finger']) {
      test(`${name} in the row had the focus and stays: one press of a ${pointer} is spent`, async ({
        page,
        browserName,
      }) => {
        await giveFinger(page, browserName);
        await mountTaker(page);
        await addToRow(page, html, within);
        const touch = await toucher(page, browserName);
        const press = (x: number) => (pointer === 'mouse' ? click(page, x, 200) : tap(touch, x, 200));
        await press(300);
        expect([await heard(page), await chartHasFocus(page)]).toEqual([[], true]);
        await press(320);
        expect(await heard(page)).toEqual(['press 320 200']);
      });
    }
  }
});

test('a popup that stays open in the row and a button with the focus cost no press', async ({ page }) => {
  await mountTaker(page);
  await addToRow(page, '<button aria-expanded="true">Panel</button>');
  await click(page, 300, 200);
  // The row can end between two pixels.
  expect(await heard(page)).toEqual([expect.stringMatching(/^press 300 (199|200)$/)]);
});

test('a dialog of the chart is open: Escape closes it, and the input is still on', async ({ page }) => {
  await mountTaker(page);
  await page.evaluate(() => {
    const dialog = window.harness.customDialog({ name: 'deposit', title: 'Deposit', content() {} });
    window.chart.chart.update({ modules: [window.taker, dialog] });
    const { deposit } = window.chart.chart.modules as unknown as { deposit: { open(): void } };
    deposit.open();
  });
  const dialog = page.getByRole('dialog', { name: 'Deposit' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await click(page, 300, 200);
  expect(await heard(page)).toEqual(['press 300 200']);
});

test('two charts with an input each: Escape ends that of the chart with the focus, and with the focus in the page one after the other', async ({
  page,
}) => {
  await mountTaker(page);
  await page.evaluate(() => {
    window.secondTaker = window.harness.inputTaker();
    window.second = window.harness.mount({ width: 400, height: 200, chart: { modules: [window.secondTaker] } });
    window.secondTaker.start();
  });
  await nextFrame(page);
  const ends = async () => [await heard(page), await page.evaluate(() => window.secondTaker.heard.splice(0))];
  await page.evaluate(() => window.second.box.querySelector<HTMLElement>('[aria-roledescription]')!.focus());
  await page.keyboard.press('Escape');
  expect(await ends()).toEqual([[], ['cancel escape']]);
  await page.evaluate(() => {
    window.secondTaker.start();
    (document.activeElement as HTMLElement).blur();
  });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const both = await ends();
  expect(both).toEqual([['cancel escape'], ['cancel escape']]);
});

test('100 times on and off: no listener is left, and nothing is inert', async ({ page }) => {
  await trackActive(page);
  await open(page);
  await mountTaker(page, { isOff: true });
  const [before, after, inert] = await page.evaluate(() => {
    const before = window.active.size;
    for (let i = 0; i < 100; i++) {
      window.taker.start();
      if (i % 2) {
        window.taker.end();
      }
    }
    return [before, window.active.size, document.querySelectorAll('[inert]').length];
  });
  expect([after, inert]).toEqual([before, 0]);
});
