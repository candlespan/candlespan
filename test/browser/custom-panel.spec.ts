// A panel of the page beside the chart: made when it opens, gone when it closes, and an error costs nothing else.
import { expect, test } from '@playwright/test';
import { expectCandles, nextFrame } from './chart-setup.ts';
import { cross, expectClosed, frame, isOpen, mountContent, opener, root, told } from './content-setup.ts';
import { errors } from './modules-setup.ts';

test('its button opens and closes it, and each opening is made and cleaned up once', async ({ page }) => {
  await mountContent(page);
  await expectClosed(page, 'panel');
  for (let i = 0; i < 3; i++) {
    await opener(page, 'News').click();
    await expect(opener(page, 'News')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('region', { name: 'News' })).toBeVisible();
    expect(await told(page)).toEqual(['news open', 'news made']);
    await opener(page, 'News').click();
    await expectClosed(page, 'panel');
    expect(await told(page)).toEqual(['news cleaned', 'news first cleanup', 'news closed']);
    expect(await page.evaluate(() => window.current.signal.aborted)).toBe(true);
  }
  expect(await errors(page)).toEqual([]);
});

test('beside the chart it has its width, and below a narrow one all of it', async ({ page }) => {
  await mountContent(page, { panel: { open: true, width: 300 } });
  const width = async (part: ReturnType<typeof root>) => (await part.boundingBox())!.width;
  const chart = () => page.evaluate(() => 900 - document.querySelector<HTMLElement>('[data-part=side]')!.offsetWidth);
  expect(await width(frame(page, 'panel'))).toBe(300);
  // A visible scrollbar has a place of its own beside the panel.
  expect(await width(root(page))).toBe(await chart());
  expect(await width(root(page))).toBeGreaterThan(580);
  await page.evaluate(() => window.apis.news.update({ width: 200 }));
  expect(await width(frame(page, 'panel'))).toBe(200);
  await page.evaluate(() => (window.chart.box.style.width = '320px'));
  await nextFrame(page);
  expect([await width(frame(page, 'panel')), await width(root(page))]).toEqual([320, 320]);
});

test('the × gives the focus back to the button. Without a button the chart gets it', async ({ page }) => {
  await mountContent(page);
  await opener(page, 'News').click();
  await page.locator('#news-one').focus();
  await cross(page, 'panel').press('Enter');
  await expect(opener(page, 'News')).toBeFocused();
  await page.evaluate(() => window.apis.news.update({ button: false }));
  await expect(opener(page, 'News')).toHaveCount(0);
  await page.evaluate(() => window.apis.news.open());
  await page.locator('#news-one').focus();
  await page.evaluate(() => window.current.close());
  await expectClosed(page, 'panel');
  await expect(root(page)).toBeFocused();
});

test('it hears of another symbol while it is open, and not after that', async ({ page }) => {
  await mountContent(page, { panel: { open: true } });
  await expect(frame(page, 'panel').locator('output')).toHaveText('AAPL');
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(frame(page, 'panel').locator('output')).toHaveText('MSFT');
  const after = await page.evaluate(() => {
    const output = window.current.element.querySelector('output')!;
    window.apis.news.close();
    window.chart.chart.update({ symbol: 'NEXT' });
    return output.textContent;
  });
  expect(after).toBe('MSFT');
});

test('keep: hidden with what was typed, and cleaned up with the module', async ({ page }) => {
  await mountContent(page, { panel: { keep: true } });
  await opener(page, 'News').click();
  await page.locator('#news-one').fill('abc');
  await cross(page, 'panel').click();
  expect(await told(page)).toEqual(['news open', 'news made', 'news closed']);
  await opener(page, 'News').click();
  await expect(page.locator('#news-one')).toHaveValue('abc');
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  expect(await told(page)).toEqual(['news open', 'news cleaned', 'news first cleanup']);
});

test('content that throws: what it began is cleaned up, the chart goes on, and it can be tried again', async ({
  page,
}) => {
  await mountContent(page, { polish: true });
  await page.evaluate(() => (window.fails = true));
  // The title is translated too, because the language has this word.
  await opener(page, 'Wiadomości').click();
  await expect(frame(page, 'panel').getByRole('alert')).toContainText('Nie udało się tego pokazać');
  await expect(frame(page, 'panel').locator('output')).toHaveCount(0);
  expect(await told(page)).toEqual(['news open', 'news made', 'news first cleanup']);
  expect(await errors(page)).toHaveLength(1);
  await page.evaluate(() => (window.fails = false));
  await frame(page, 'panel').getByRole('button', { name: 'Ponów' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#news-one')).toBeVisible();
  // The focus stays in the panel, though the button that had it is gone.
  await expect(frame(page, 'panel').locator('[data-part=content]')).toBeFocused();
  await expectCandles(page);
  expect(await errors(page)).toHaveLength(1);
});

test('fail: an error that comes later, or while it is made, ends the content in the same way', async ({ page }) => {
  await mountContent(page);
  await page.evaluate(() => {
    window.apis.news.update({
      content(element, chart) {
        window.told.push('made');
        chart.onCleanup(() => window.told.push('cleaned'));
        Object.assign(window, { later: () => chart.fail(new Error('late')) });
        if (window.fails) {
          chart.fail(new Error('at once'));
        }
        element.append('fine');
      },
    });
    window.fails = true;
    window.apis.news.open();
  });
  const alert = frame(page, 'panel').getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(frame(page, 'panel')).not.toContainText('fine');
  await page.evaluate(() => (window.fails = false));
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(frame(page, 'panel')).toContainText('fine');
  await page.evaluate(() => {
    const { later } = window as unknown as { later(): void };
    later();
    later();
  });
  await expect(alert).toBeVisible();
  expect(await told(page)).toEqual(['news open', 'made', 'cleaned', 'made', 'cleaned']);
  expect(await errors(page)).toHaveLength(2);
});

test('content that closes itself while it is made leaves nothing', async ({ page }) => {
  await mountContent(page);
  const cleaned = await page.evaluate(() => {
    let cleaned = 0;
    window.apis.news.update({
      content(element, { close, onCleanup }) {
        close();
        onCleanup(() => cleaned++);
        element.append('late');
        return () => cleaned++;
      },
    });
    window.apis.news.open();
    return cleaned;
  });
  expect(cleaned).toBe(2);
  expect(await isOpen(page, 'news')).toBe(false);
  await expectClosed(page, 'panel');
  await page.evaluate(() => window.apis.news.update({ content: (element) => element.append('fine') }));
  await opener(page, 'News').click();
  await expect(frame(page, 'panel').locator('[data-part=content]')).toHaveText('fine');
});

test('open from the start: the content finds itself in the page, and one that is gone by then is not made', async ({
  page,
}) => {
  await mountContent(page);
  const widths = await page.evaluate(async () => {
    const { customPanel, customButton } = window.harness;
    const widths: number[] = [];
    const panel = () =>
      customPanel({
        name: 'measured',
        title: 'Measured',
        open: true,
        content: (element) => void widths.push(element.clientWidth),
      });
    const { chart } = window.chart;
    chart.update({ modules: [panel()] });
    chart.update({ modules: [customButton({ name: 'help', label: 'Help', onPress() {} })] });
    await Promise.resolve();
    widths.push(-1);
    chart.update({ modules: [panel()] });
    await Promise.resolve();
    return widths;
  });
  expect(widths).toEqual([-1, 256]);
});

test('another content while it is open is made at once, and the rest of the options do not make it anew', async ({
  page,
}) => {
  await mountContent(page, { panel: { open: true } });
  await told(page);
  await page.evaluate(() => window.apis.news.update({ title: 'Headlines', button: { label: 'Read' } }));
  await expect(page.getByRole('region', { name: 'Headlines' })).toBeVisible();
  await expect(opener(page, 'Read')).toHaveAttribute('aria-expanded', 'true');
  expect(await told(page)).toEqual([]);
  await page.evaluate(() => window.apis.news.update({ content: (element) => element.append('new') }));
  expect(await told(page)).toEqual(['news cleaned', 'news first cleanup']);
  await expect(frame(page, 'panel').locator('[data-part=content]')).toHaveText('new');
});

test('the chart is destroyed while it is open', async ({ page }) => {
  await mountContent(page, { panel: { open: true } });
  await told(page);
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await told(page)).toEqual(['news cleaned', 'news first cleanup']);
  await expect(page.locator('[data-part=panel]')).toHaveCount(0);
});

test('Escape in a dialog or a popover of the content closes that alone, and the next one the panel', async ({
  page,
}) => {
  await mountContent(page, { panel: { open: true } });
  for (const kind of ['dialog', 'popover'] as const) {
    await page.evaluate((kind) => {
      const inner = window.current.element.appendChild(document.createElement(kind === 'dialog' ? 'dialog' : 'div'));
      inner.append(Object.assign(document.createElement('input'), { id: kind }));
      if (inner instanceof HTMLDialogElement) {
        return inner.showModal();
      }
      inner.popover = 'auto';
      inner.showPopover();
    }, kind);
    await page.locator(`#${kind}`).press('Escape');
    await expect(page.locator(`#${kind}`)).toBeHidden();
    expect(await isOpen(page, 'news')).toBe(true);
  }
  await page.locator('#news-one').press('Escape');
  await expectClosed(page, 'panel');
  expect(await errors(page)).toEqual([]);
});
