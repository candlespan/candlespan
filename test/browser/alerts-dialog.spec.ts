import { expect, test, type Page } from '@playwright/test';
import { alertAt } from '../helpers/some-alerts.ts';
import { api, lineAt, mountAlerts, priceAt, serve } from './alerts-setup.ts';
import { nextFrame } from './chart-setup.ts';
import { at, PLOT } from './input-setup.ts';

const dialog = (page: Page, name: string | RegExp = 'Alerts') => page.getByRole('dialog', { name });
const button = (page: Page, name: string | RegExp) => dialog(page, /./).getByRole('button', { name });
const news = (page: Page) => page.locator('[data-part=alert-news]');
/** What has just opened hears of no press for half a second. */
const settled = (page: Page) => page.waitForTimeout(550);
const FIRED = { time: Date.UTC(2026, 3, 30, 14, 6, 12), price: 103.2 };

async function openList(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Alerts', exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await settled(page);
}

test('a new alert is typed with a comma, saved, and taken back', async ({ page }) => {
  await mountAlerts(page, []);
  const price = await priceAt(page, 200);
  await openList(page);
  await button(page, 'New alert').click();
  const field = dialog(page, /New alert/).getByRole('textbox', { name: 'Price' });
  await expect(field).toBeFocused();
  await field.fill(price.toFixed(2).replace('.', ','));
  await field.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await expect(button(page, new RegExp(`^Edit, AAPL ${price.toFixed(2)}, Reaches`))).toBeVisible();
  await expect(button(page, 'Undo')).toBeHidden();
  // By key: Safari gives a button no focus for a press with the mouse.
  await button(page, /^Pause: /).press('Enter');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  // The focus stays with that alert.
  await expect(button(page, /^Resume: /)).toBeFocused();
  await button(page, 'Undo').click();
  await expect(page.getByRole('heading', { name: 'Active' })).toBeVisible();
  await button(page, 'Close').click();
  await expect(page.getByRole('button', { name: 'Alerts', exact: true })).toBeFocused();
  expect(await lineAt(page, price)).toBeGreaterThan(20);
});

test('a channel that only the server knows has its own name, also one that every object has', async ({ page }) => {
  const channels = ['constructor'];
  await mountAlerts(page, [{ ...alertAt(103), channels }]);
  await openList(page);
  await expect(dialog(page)).toContainText('constructor');
  await expect(dialog(page)).not.toContainText('native code');
  await button(page, /^Edit/).click();
  await expect(page.getByRole('switch', { name: 'constructor', exact: true })).toBeVisible();
});

test('a price between two steps is not saved, and the nearest one is named', async ({ page }) => {
  await mountAlerts(page, [], { info: { tickSize: 0.05 } });
  await api(page, (alerts) => alerts.create({ symbolId: 'AAPL', price: 103 }));
  await settled(page);
  const field = page.getByRole('textbox', { name: 'Price' });
  await field.fill('103.02');
  await expect(page.getByText('The nearest price is 103.00')).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(button(page, 'Save')).toHaveAttribute('aria-disabled', 'true');
  await field.press('Enter');
  await field.press('ArrowUp');
  await expect(field).toHaveValue('103.05');
  await button(page, 'Save').click();
  await expect.poll(() => page.evaluate(() => window.server.alerts.map(({ rule }) => rule.price))).toEqual([103.05]);
  await expect(dialog(page, /./)).toBeHidden();
});

test('one that fires is told once on the chart, and its record is deleted with two presses', async ({ page }) => {
  await mountAlerts(page, [alertAt(103)]);
  await expect.poll(() => api(page, ({ now }) => now.all.length)).toBe(1);
  await serve(page, [alertAt(103, { fired: FIRED, text: 'Sell half' })]);
  await expect(news(page)).toContainText('AAPL reached 103.00');
  await expect(news(page)).toContainText('Sell half · At 103.20');
  await serve(page, [alertAt(103, { fired: FIRED })]);
  await expect(news(page).getByRole('button', { name: /^Close: / })).toHaveCount(1);
  await news(page)
    .getByRole('button', { name: /^AAPL reached/ })
    .click();
  await expect(news(page)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Fired' })).toBeVisible();
  await settled(page);
  await button(page, /^Delete: /).press('Enter');
  expect(await page.evaluate(() => window.server.alerts.length)).toBe(1);
  await expect(button(page, /^Delete for good: /)).toBeFocused();
  await page.waitForTimeout(350); // no double tap
  await button(page, /^Delete for good: /).click();
  await expect(page.getByText('No alerts yet')).toBeVisible();
  await expect(button(page, 'Undo')).toBeHidden();
});

test('the row with the focus of the keyboard has a line around it, and the mouse does not take that away', async ({
  page,
}) => {
  await mountAlerts(page, [alertAt(103)]);
  await openList(page);
  const row = button(page, /^Edit, /);
  await expect(row).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await row.focus();
  await expect(row).toHaveCSS('outline-style', 'solid');
  await row.hover();
  await button(page, 'Close').hover();
  await expect(row).toHaveCSS('outline-style', 'solid');
  await button(page, /^Pause: /).focus();
  await expect(row).toHaveCSS('outline-style', 'none');
  await row.hover();
  await expect(row).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('so has what a fired alert says on the chart', async ({ page }) => {
  await mountAlerts(page, [alertAt(103)]);
  await expect.poll(() => api(page, ({ now }) => now.all.length)).toBe(1);
  await serve(page, [alertAt(103, { fired: FIRED })]);
  const words = news(page).getByRole('button', { name: /^AAPL reached/ });
  await expect(words).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await words.focus();
  await expect(words).toHaveCSS('outline-style', 'solid');
  await words.blur();
  await expect(words).toHaveCSS('outline-style', 'none');
});

test('an alert that is deleted by key gives the focus to the next one, or to the one before, and the list goes there', async ({
  page,
}) => {
  await mountAlerts(
    page,
    Array.from({ length: 20 }, (_, i) => alertAt(80 + i)),
  );
  await expect.poll(() => api(page, ({ now }) => now.all.length)).toBe(20);
  await openList(page);
  const bins = button(page, /^Delete: /);
  const names = await bins.evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')!));
  const isSeen = (name: string) =>
    button(page, name).evaluate((each) => {
      const [own, list] = [each, each.closest('[role=list]')!.parentElement!].map((part) =>
        part.getBoundingClientRect(),
      );
      return own!.top >= list!.top - 1 && own!.bottom <= list!.bottom + 1;
    });
  const remove = async (name: string, next: string) => {
    await button(page, name).press('Enter');
    await expect(button(page, name)).toHaveCount(0);
    await expect(button(page, next)).toBeFocused();
    expect([await isSeen(next), await page.evaluate(() => scrollY)]).toEqual([true, 0]);
  };
  await remove(names[14]!, names[15]!);
  await remove(names[19]!, names[18]!);
  await remove(names[18]!, names[17]!);
  await remove(names[0]!, names[1]!);
  // One that somebody else deletes takes the focus from its row, and "Edit" does not become "Delete".
  await button(page, /^Edit, AAPL 90/).focus();
  await serve(page, [alertAt(86), alertAt(91), alertAt(92)]);
  await expect(button(page, /^Edit, AAPL 86/)).toBeFocused();
  // The highest price stands first.
  await remove(names[13]!, names[8]!);
  await remove(names[8]!, names[7]!);
  await button(page, names[7]!).press('Enter');
  await expect(page.getByText('No alerts yet')).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Alerts' })).toBeFocused();
});

test('a list from the start has no news', async ({ page }) => {
  await mountAlerts(page, [alertAt(103, { fired: FIRED })]);
  await expect.poll(() => api(page, ({ now }) => now.all.length)).toBe(1);
  await expect(news(page)).toBeHidden();
});

test('a refusal is read in the form, and the text of the trader stays', async ({ page }) => {
  await mountAlerts(page, []);
  await page.evaluate(() => void (window.server.save = () => ({ refused: { text: 'You can have 50 alerts' } })));
  await api(page, (alerts) => alerts.create({ symbolId: 'AAPL', price: 103 }));
  await settled(page);
  await page.getByRole('textbox', { name: 'Message' }).fill('Sell half');
  await button(page, 'Save').click();
  await expect(dialog(page, /./).getByRole('alert')).toHaveText('You can have 50 alerts');
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue('Sell half');
});

test('the bell opens its form, which closes when the alert fires, and Back of a phone goes to the list', async ({
  page,
}) => {
  await mountAlerts(page, []);
  const price = await priceAt(page, 200);
  await serve(page, [alertAt(price)]);
  await expect.poll(() => lineAt(page, price)).toBeGreaterThan(20);
  await page.mouse.click(...(await at(page, PLOT.width / 2, 200)));
  await expect(dialog(page, /^Edit alert/)).toBeVisible();
  await serve(page, [alertAt(price, { fired: { time: 1, price } })]);
  await expect(dialog(page, /./)).toBeHidden();

  await serve(page, [alertAt(price)]);
  await news(page)
    .getByRole('button', { name: /^Close: / })
    .click();
  await openList(page);
  await button(page, /^Edit, /).click();
  await expect(dialog(page, /^Edit alert/)).toBeVisible();
  await dialog(page, /./).evaluate((element) => element.dispatchEvent(new Event('cancel', { cancelable: true })));
  await expect(dialog(page, 'Alerts')).toBeVisible();
  await expect(button(page, /^Edit, /)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page, /./)).toBeHidden();
});

test('the sign out closes the list, and nothing of the account is left', async ({ page }) => {
  await mountAlerts(page, [alertAt(103)]);
  await expect.poll(() => api(page, ({ now }) => now.all.length)).toBe(1);
  await serve(page, [alertAt(103, { fired: FIRED })]);
  await openList(page);
  await api(page, (alerts) => alerts.update({ source: null }));
  await expect(dialog(page, /./)).toBeHidden();
  await expect(news(page)).toBeHidden();
  expect(await page.evaluate(() => window.chart.box.textContent)).not.toContain('103.20');
});

test('nor is what was typed into the form', async ({ page }) => {
  await mountAlerts(page, []);
  await api(page, (alerts) => alerts.create({ symbolId: 'AAPL', price: 103 }));
  await page.getByRole('textbox', { name: 'Message' }).fill('Sell half');
  await api(page, (alerts) => alerts.update({ source: null }));
  await expect(dialog(page, /./)).toBeHidden();
  expect(
    await page.evaluate(() => [...window.chart.box.querySelectorAll('input')].map(({ value }) => value).join('')),
  ).toBe('');
});

test('without "save" the list can only be read', async ({ page }) => {
  await mountAlerts(page, []);
  await page.evaluate(() => {
    const { alerts } = window.chart.chart.modules as unknown as { alerts: { update(options: object): void } };
    alerts.update({
      source: {
        getAlerts: () => ({ alerts: [{ id: 'a', symbolId: 'AAPL', rule: { kind: 'price', price: 103, when: 'up' } }] }),
      },
    });
  });
  await openList(page);
  await expect(page.getByText('AAPL 103.00')).toBeVisible();
  await expect(dialog(page).getByRole('button')).toHaveText(['']); // only "Close"
});

test('a form of the page saves with the same rules, and one that throws can be tried again', async ({ page }) => {
  await mountAlerts(page, []);
  await page.evaluate(() => {
    let isBroken = true;
    const { alerts } = window.chart.chart.modules as unknown as {
      alerts: { update(options: object): void; create(at: object): void };
    };
    alerts.update({
      form({
        element,
        fields,
        save,
        close,
        signal,
      }: {
        element: HTMLElement;
        fields: object;
        save(fields: object): Promise<unknown>;
        close(): void;
        signal: AbortSignal;
      }) {
        if (isBroken) {
          isBroken = false;
          throw new Error('broken');
        }
        const own = document.createElement('button');
        own.textContent = 'Mine';
        own.onclick = () => void save({ ...fields, text: 'mine' }).then(close);
        element.append(own);
        signal.addEventListener('abort', () => (document.title = 'gone'));
      },
    });
    alerts.create({ symbolId: 'AAPL', price: 103 });
  });
  await expect(page.getByText('Could not be shown')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('button', { name: 'Mine' }).click();
  await expect(dialog(page, /./)).toBeHidden();
  expect(await page.evaluate(() => [window.server.alerts[0]!.text, document.title])).toEqual(['mine', 'gone']);
});

test('notifications of the browser are asked for with a press only, and a refusal turns the switch off', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const seen = { asked: 0, shown: [] as string[], answer: 'denied' };
    class Fake {
      static requestPermission = async () => (seen.asked++, seen.answer);
      constructor(title: string) {
        seen.shown.push(title);
      }
      close() {}
    }
    Object.assign(window, { Notification: Fake, seen });
    Object.defineProperty(window, 'isSecureContext', { value: true });
  });
  const seen = () =>
    page.evaluate(() => (window as unknown as { seen: { asked: number; shown: string[]; answer: string } }).seen);
  await mountAlerts(page, [alertAt(103), alertAt(104)]);
  await openList(page);
  expect((await seen()).asked).toBe(0);
  const own = page.getByRole('switch', { name: 'Browser notifications' });
  await own.click();
  await expect(own).not.toBeChecked();
  await page.evaluate(() => void ((window as unknown as { seen: { answer: string } }).seen.answer = 'granted'));
  await own.click();
  await expect(own).toBeChecked();
  await serve(page, [alertAt(103, { fired: FIRED }), alertAt(104)]);
  await expect.poll(seen).toMatchObject({ asked: 2, shown: ['AAPL reached 103.00'] });
});

test('without our button the page opens the list, and gets the focus back', async ({ page }) => {
  await mountAlerts(page, []);
  await api(page, (alerts) => alerts.update({ controls: false }));
  await expect(page.getByRole('button', { name: 'Alerts', exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const own = document.createElement('button');
    own.textContent = 'Mine';
    own.onclick = () =>
      (window.chart.chart.modules as unknown as { alerts: { open(at: HTMLElement): void } }).alerts.open(own);
    document.body.prepend(own);
  });
  await page.getByRole('button', { name: 'Mine' }).click();
  await settled(page);
  await button(page, 'Close').click();
  await expect(page.getByRole('button', { name: 'Mine' })).toBeFocused();
  await nextFrame(page);
});
