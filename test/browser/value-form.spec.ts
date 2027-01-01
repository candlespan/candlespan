// The small form with one field, alone at a button above the chart, with a date in it.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import { css } from './controls-setup.ts';
import { giveFinger } from './finger-setup.ts';

declare global {
  interface Window {
    form: { focus(): void; close(): void; taken: string[]; closed: boolean[]; refuse: string | null; escapes: number };
  }
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'From the start of a day' });
const day = (page: Page) => dialog(page).locator('input');
const take = (page: Page) => dialog(page).getByRole('button', { name: 'Set' });
const opener = (page: Page) => page.getByRole('button', { name: 'Day' });
/** What was asked to be taken, and how the form has closed. */
const told = (page: Page) => page.evaluate(() => [window.form.taken, window.form.closed]);

/** The button is in window.chart, and opens the form with a key or a press. */
async function mountForm(page: Page, { light = false, width = 800 } = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ light, width }) => {
      const { harness } = window;
      const host = document.createElement('div');
      const button = document.createElement('button');
      button.textContent = 'Day';
      host.append(button);
      window.form = { focus() {}, close() {}, taken: [], closed: [], refuse: null, escapes: 0 };
      button.addEventListener('click', () => {
        const attributes = { type: 'date', min: '1900-01-01' };
        const content = { title: 'From the start of a day', take: 'Set', start: '', attributes };
        const form = harness.openValueForm(host, harness.fromRow(264, '0px'), content, {
          take: (text) => (window.form.taken.push(text), window.form.refuse),
          close: (hadFocus) => void window.form.closed.push(hadFocus),
        });
        Object.assign(window.form, form);
      });
      window.chart = harness.mount({
        bare: true,
        bars: 300,
        width,
        height: 400,
        chart: {
          modules: [harness.theme(light ? harness.light : harness.dark), harness.study('day', { element: host })],
        },
      });
      window.addEventListener('keydown', ({ key }) => key === 'Escape' && window.form.escapes++);
    },
    { light, width },
  );
  await nextFrame(page);
}

async function openForm(page: Page): Promise<void> {
  await opener(page).focus();
  await page.keyboard.press('Enter');
  await expect(day(page)).toBeFocused();
}

test('Enter takes it, and so does the button', async ({ page }) => {
  await mountForm(page);
  await openForm(page);
  await day(page).fill('2026-03-12');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  expect(await told(page)).toEqual([['2026-03-12'], [true]]);
  await openForm(page);
  await day(page).fill('2026-03-13');
  await take(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await told(page)).toEqual([
    ['2026-03-12', '2026-03-13'],
    [true, true],
  ]);
  // One that is closed twice, or after it has closed, tells it once.
  await openForm(page);
  await page.evaluate(() => (window.form.close(), window.form.close()));
  expect(await told(page)).toEqual([
    ['2026-03-12', '2026-03-13'],
    [true, true, true],
  ]);
});

test('typed digit by digit: nothing is taken', async ({ page, browserName }) => {
  await mountForm(page);
  await openForm(page);
  // The same whether the day or the month comes first.
  for (const part of ['03', '03', '2026']) {
    await page.keyboard.type(part);
    // The others go on by themselves. After the year it would leave the form.
    if (browserName === 'webkit' && part !== '2026') {
      await page.keyboard.press('Tab');
    }
  }
  await expect(day(page)).toHaveValue('2026-03-03');
  await day(page).focus();
  expect(await told(page)).toEqual([[], []]);
  await page.keyboard.press('Enter');
  expect(await told(page)).toEqual([['2026-03-03'], [true]]);
});

test('a held Enter counts once, also the one that has opened the form', async ({ page }) => {
  await mountForm(page);
  await page.evaluate(() => (window.form.refuse = 'No'));
  await opener(page).focus();
  await page.keyboard.down('Enter');
  await expect(day(page)).toBeFocused();
  await page.keyboard.down('Enter');
  expect(await told(page)).toEqual([[], []]);
  await page.keyboard.up('Enter');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.down('Enter');
  }
  expect(await told(page)).toEqual([[''], []]);
  await page.keyboard.up('Enter');
  await take(page).focus();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.down('Enter');
  }
  expect(await told(page)).toEqual([['', ''], []]);
});

test('a reason stays until something is typed, and is spoken once', async ({ page }) => {
  await mountForm(page);
  await openForm(page);
  const spoken = dialog(page).locator('[aria-live=polite]');
  // There before its text is.
  await expect(spoken).toHaveCount(1);
  await expect(spoken).toHaveText('');
  await expect(day(page)).toHaveAccessibleName('From the start of a day');
  const changes = await spoken.evaluateHandle((part) => {
    const changes: string[] = [];
    new MutationObserver(() => changes.push(part.textContent!)).observe(part, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return changes;
  });
  await page.evaluate(() => (window.form.refuse = 'Too far back'));
  await day(page).fill('1990-01-01');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(day(page)).toHaveAccessibleDescription('Too far back');
  await expect(day(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(day(page)).toBeFocused();
  await day(page).fill('2026-03-12');
  await expect(spoken).toHaveText('');
  await expect(day(page)).toHaveAttribute('aria-invalid', 'false');
  expect(await changes.jsonValue()).toEqual(['Too far back', '']);
  expect((await told(page))[1]).toEqual([]);
});

test('Escape: nothing taken, and a dialog of the page around the chart stays open', async ({ page }) => {
  await mountForm(page);
  await page.evaluate(() => {
    const around = document.createElement('dialog');
    around.id = 'around';
    window.chart.box.replaceWith(around);
    around.append(window.chart.box);
    around.showModal();
  });
  await nextFrame(page);
  await openForm(page);
  await day(page).fill('2026-03-12');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  expect(await told(page)).toEqual([[], [true]]);
  await expect(page.locator('#around')).toHaveAttribute('open');
  expect(await page.evaluate(() => window.form.escapes)).toBe(0);
});

test('a press outside closes it without the focus, one in it does not', async ({ page }) => {
  await mountForm(page);
  await openForm(page);
  await dialog(page).getByText('From the start of a day').click();
  await expect(dialog(page)).toBeVisible();
  // The focus is still inside, for the Escape.
  expect(await dialog(page).evaluate((part) => part.contains(document.activeElement))).toBe(true);
  await page.locator('canvas[data-layer=overlay]').click({ position: { x: 500, y: 250 } });
  await expect(dialog(page)).toHaveCount(0);
  expect(await told(page)).toEqual([[], [false]]);
});

test('the calendar of the browser leaves it open, also in a frame', async ({ page }) => {
  await mountForm(page);
  await page.evaluate(() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    Object.assign(frame.style, { display: 'block', width: '900px', height: '560px' });
    frame.src = location.href;
  });
  const frame = (await (await page.waitForSelector('iframe')).contentFrame())!;
  await frame.waitForFunction(() => window.harness);
  await frame.evaluate(() => {
    const host = document.body.appendChild(document.createElement('div'));
    window.form = { focus() {}, close() {}, taken: [], closed: [], refuse: null, escapes: 0 };
    window.harness.openValueForm(
      host,
      { width: '264px' },
      { title: 'Day', take: 'Set', start: '2026-03-12', attributes: { type: 'date' } },
      { take: () => null, close: (hadFocus) => void window.form.closed.push(hadFocus) },
    );
    const input = host.querySelector('input')!;
    // It needs a press of a person.
    input.addEventListener('keydown', ({ key }) => key === 'p' && input.showPicker?.());
  });
  await frame.locator('input').focus();
  await page.keyboard.press('p');
  await page.waitForTimeout(500);
  expect(await frame.evaluate(() => window.form.closed)).toEqual([]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test('the dialog has the focus, the field 16 px text, both 44 px high', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    await mountForm(page, { width: 390 });
    await opener(page).tap();
    await expect(dialog(page)).toBeFocused();
    expect(await css(day(page), 'font-size')).toEqual(['16px']);
    for (const part of [day(page), take(page)]) {
      expect((await part.boundingBox())!.height).toBe(44);
    }
    // Whole, and on one line.
    const [field, button, box] = await Promise.all(
      [day(page), take(page), dialog(page)].map(async (part) => (await part.boundingBox())!),
    );
    expect(field!.y).toBe(button!.y);
    expect(field!.width).toBeGreaterThan(140);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await day(page).fill('2026-03-12');
    await take(page).tap();
    await expect(dialog(page)).toHaveCount(0);
    expect((await told(page))[0]).toEqual(['2026-03-12']);
  });
});

test('under a strict Content Security Policy', async ({ page }) => {
  await page.goto('/test/browser/csp.html?form');
  const form = page.getByRole('dialog', { name: 'Day' });
  await expect(form.locator('input')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(form.getByText('No')).toBeVisible();
  expect(await css(form, 'position')).toEqual(['absolute']);
  expect(await page.evaluate(() => document.body.dataset.violations ?? '')).toBe('');
});
