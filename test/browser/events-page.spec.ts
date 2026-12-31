// What the page does with a press, and shows in the dialog.
import { expect, test, type Page } from '@playwright/test';
import { dividend, news } from '../helpers/some-events.ts';
import { nextFrame } from './chart-setup.ts';
import { api, FIRST, DAY, mountEvents, placeOf, settled } from './events-setup.ts';
import { at } from './input-setup.ts';

declare global {
  interface Window {
    /** What the functions of the page have heard. */
    heard: string[];
  }
}

const dayAt = (back: number) => new Date(FIRST + (119 - back) * DAY).toISOString().slice(0, 10);
const dialog = (page: Page) => page.getByRole('dialog', { name: /AAPL$/ });
const content = (page: Page) => dialog(page).locator('[data-part=content]');
const heard = (page: Page) => page.evaluate(() => window.heard.splice(0));

async function press(page: Page, back: number): Promise<void> {
  const { x, height } = await placeOf(page, back);
  await page.mouse.click(...(await at(page, x, height - 22)));
}

/** Two events, and functions of the page that write down what they hear. `popup`: with one, that has a field. */
async function setup(page: Page, { popup = false } = {}): Promise<void> {
  await mountEvents(page, { source: [news(dayAt(2)), dividend(dayAt(4), { id: 'other' })] });
  await page.evaluate((hasPopup) => {
    window.heard = [];
    const update = (options: object) =>
      (window.chart.chart.modules as unknown as { events: { update(options: object): void } }).events.update(options);
    if (!hasPopup) {
      return;
    }
    update({
      popup({
        event,
        element,
        signal,
      }: {
        event: { id: string; title?: string };
        element: HTMLElement;
        signal: AbortSignal;
      }) {
        window.heard.push(`fill ${event.title ?? event.id}`);
        signal.addEventListener('abort', () => window.heard.push('abort'));
        element.append(Object.assign(document.createElement('input'), { ariaLabel: 'Note' }));
        return () => void window.heard.push('clean');
      },
    });
  }, popup);
}

test('the page takes a press: its own dialog gets the focus, and ours does not open', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    const own = document.body.appendChild(
      Object.assign(document.createElement('dialog'), { id: 'own', innerHTML: '<button>Report</button>' }),
    );
    const { events } = window.chart.chart.modules as unknown as {
      events: { isOpen: boolean; update(options: object): void };
    };
    events.update({
      onPress({ event, preventDefault }: { event: { kind: string }; preventDefault(): void }) {
        window.heard.push(`${event.kind} ${events.isOpen}`);
        if (event.kind !== 'news') {
          return;
        }
        preventDefault();
        own.showModal();
      },
    });
  });
  await press(page, 2);
  await expect(page.getByRole('button', { name: 'Report' })).toBeFocused();
  await expect(dialog(page)).toBeHidden();
  expect(await heard(page)).toEqual(['news false']);
  await page.evaluate(() => (document.querySelector('#own') as HTMLDialogElement).close());
  // One that it does not take, from the list: our text, and Back goes to the list.
  await page.getByRole('button', { name: 'Events', exact: true }).click();
  await settled(page);
  await dialog(page)
    .getByRole('listitem')
    .getByRole('button', { name: /Dividend/ })
    .click();
  await expect(dialog(page).getByRole('heading', { name: 'Dividend of 0.60 USD' })).toBeFocused();
  expect(await heard(page)).toEqual(['dividend false']);
  await settled(page);
  await dialog(page).getByRole('button', { name: 'Back' }).click();
  await expect(
    dialog(page)
      .getByRole('listitem')
      .getByRole('button', { name: /Dividend/ }),
  ).toBeFocused();
});

test('a press that throws, or ends the chart', async ({ page }) => {
  await setup(page);
  const listen = (what: 'throw' | 'destroy') =>
    page.evaluate((what) => {
      const { events } = window.chart.chart.modules as unknown as { events: { update(options: object): void } };
      events.update({
        onPress() {
          if (what === 'destroy') {
            return window.chart.chart.destroy();
          }
          throw new Error('No report');
        },
      });
    }, what);
  await listen('throw');
  await press(page, 2);
  await expect(dialog(page).getByRole('heading', { name: 'A headline' })).toBeFocused();
  await page.keyboard.press('Escape');
  await listen('destroy');
  await press(page, 2);
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('the page fills the dialog, again when the event is corrected, and cleans up once', async ({ page }) => {
  await setup(page, { popup: true });
  await press(page, 2);
  await expect(content(page).getByRole('textbox', { name: 'Note' })).toBeVisible();
  await content(page).getByRole('textbox').fill('Mine');
  // The same content from another answer changes nothing.
  await api(page, (events, source) => events.update({ source }), [news(dayAt(2)), dividend(dayAt(4), { id: 'other' })]);
  await nextFrame(page);
  await expect(content(page).getByRole('textbox')).toHaveValue('Mine');
  expect(await heard(page)).toEqual(['fill A headline']);
  await api(page, (events, source) => events.update({ source }), [news(dayAt(2), { title: 'Corrected' })]);
  await expect(dialog(page).getByRole('heading', { name: 'Corrected' })).toBeVisible();
  await expect(content(page).getByRole('textbox')).toHaveValue('');
  expect(await heard(page)).toEqual(['abort', 'clean', 'fill Corrected']);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(await heard(page)).toEqual(['abort', 'clean']);
  await press(page, 2);
  expect(await heard(page)).toEqual(['fill Corrected']);
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await heard(page)).toEqual(['abort', 'clean']);
});

test('a filling that throws can be tried again, and one can close the dialog at once', async ({ page }) => {
  await setup(page);
  const fill = (body: string) =>
    page.evaluate((body) => {
      const popup = new Function('place', body);
      (window.chart.chart.modules as unknown as { events: { update(options: object): void } }).events.update({ popup });
    }, body);
  await fill(
    "if (!window.heard.includes('ready')) throw new Error('Not yet'); place.element.textContent = 'Here it is'",
  );
  await press(page, 2);
  await expect(content(page)).toContainText('Could not be shown');
  await page.evaluate(() => window.heard.push('ready'));
  await content(page).getByRole('button', { name: 'Retry' }).click();
  await expect(content(page)).toHaveText('Here it is');
  await page.keyboard.press('Escape');
  await fill('place.close()');
  await press(page, 2);
  await expect(dialog(page)).toBeHidden();
  expect(await api(page, (events) => events.isOpen)).toBe(false);
  // Without it ours are back.
  await api(page, (events) => events.update({ popup: undefined }));
  await press(page, 4);
  await expect(dialog(page)).toContainText('Dividends · AAPL');
});

test('a wrong option changes nothing, and a layout keeps which kinds are off and nothing about the events', async ({
  page,
}) => {
  await mountEvents(page, {
    source: [news(dayAt(2))],
    available: ['news', 'rating'],
    looks: { rating: { label: 'Ratings' } },
  });
  const refused = await api(page, (events) => {
    try {
      events.update({ hidden: ['news'], looks: { rating: { label: 'Other', color: 'no color' } } });
    } catch (error) {
      return String(error);
    }
    return '';
  });
  expect(refused).toContain('"looks.rating.color" is no color: "no color"');
  expect(await api(page, (events) => events.now.hidden)).toEqual([]);
  await api(page, (events) => events.set({ hidden: ['rating'] }));
  const saved = await page.evaluate(() => window.chart.chart.saved);
  expect(JSON.stringify(saved)).toContain('"events":{"hidden":["rating"]}');
  expect(JSON.stringify(saved)).not.toContain('headline');
  // The page takes the kind away and brings it back: the choice of the trader is still there.
  expect(await api(page, (events) => (events.update({ available: ['news'] }), events.now.hidden))).toEqual([]);
  expect(await api(page, (events) => (events.update({ available: undefined }), events.now.hidden))).toEqual(['rating']);
});
