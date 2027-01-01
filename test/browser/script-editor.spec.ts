// The editor on the page examples/scripts.html: with Monaco, the real sandbox and the storage of the browser.
import { expect, test } from '@playwright/test';
import { change, monaco, open, openMonaco, panel, press, row, shortcut, SLOW, word } from './script-editor-setup.ts';

test('nothing of the editor is loaded before it is needed, and the compiler only within the sandbox', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => void asked.push(new URL(request.url()).pathname));
  const those = (part: RegExp) => asked.filter((path) => part.test(path));
  const [editor, compiler] = [/\/scripts\/editor\/|\/scripts\/saving|candlespan-monaco/, /sucrase/];
  await open(page);
  expect(those(editor)).toEqual([]);
  await openMonaco(page);
  expect(those(editor).length).toBeGreaterThan(0);
  await press(page, 'Add to chart');
  // Beside the editor its row can stand behind "+1".
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);
  expect(those(compiler)).toEqual([]);
});

test('a trader writes a script, sees it on the chart, changes it, and it is there after a reload', async ({ page }) => {
  test.slow(); // builds Monaco twice, and the sandbox too
  await open(page);
  await openMonaco(page);
  await expect(panel(page)).toContainText('Press Add to chart to see it');
  await press(page, 'Add to chart');
  await expect(panel(page).getByRole('status')).toHaveText('Saved. The chart shows this version', SLOW);
  await expect(row(page, 'Trend')).toHaveText(/^Trend 10 40\D*\d+\.\d\d\D*\d+\.\d\d(, late)?$/);

  await change(page, "'Trend'", 'Slope'); // the quotes are no part of the word
  await expect(panel(page)).toContainText('Version 1, not saved');
  await shortcut(page, 's');
  await expect(row(page, 'Slope')).toHaveText(/\d\.\d\d(, late)?$/);
  await expect(panel(page)).toContainText('Version 2');
  await expect(row(page, 'Trend')).toHaveCount(0);

  await page.reload();
  await expect(row(page, 'Slope')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await openMonaco(page, 'Edit Slope');
  await expect(monaco(page).locator('.view-lines')).toContainText('Slope', SLOW);
  await expect(panel(page)).toContainText('Your scripts are only in this browser');
});

test('completion knows what a bar has, and a mistake stands with its line before any run', async ({ page }) => {
  await open(page);
  await openMonaco(page);
  await change(page, 'slowColor', 'slow');
  await expect(panel(page).getByRole('button', { name: /^line 13: / })).toBeVisible(SLOW);
  await shortcut(page, 'z');
  await expect(panel(page).getByRole('button', { name: /^line / })).toHaveCount(0);
  // Monaco has only the lines that are in view, and where letters are taller that one is not.
  for (let line = 0; line < 8; line++) {
    await page.keyboard.press('ArrowDown');
  }
  await word(page, 'return').click();
  await page.keyboard.press('Home');
  await page.keyboard.type('const now = Math.');
  await expect(monaco(page).locator('.suggest-widget')).toContainText('abs', SLOW);
  await expect(monaco(page).locator('.suggest-widget')).not.toContainText('random');
  await page.keyboard.press('Escape');
  await shortcut(page, 'Shift+k'); // the line goes
  // Monaco hides it again when the text still moves, and then waits for the next move of the mouse.
  await expect(async () => {
    await word(page, 'calm').hover();
    await word(page, 'ema').hover();
    await expect(monaco(page).locator('.monaco-hover').first()).toContainText(
      'An average in which newer values count more',
      { timeout: 5000 },
    );
  }).toPass(SLOW);
});

test('a mistake of a run names its line, a press goes there, and the version that worked stays on the chart', async ({
  page,
}) => {
  await open(page);
  await openMonaco(page);
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  // No mistake for TypeScript: only the run knows it.
  await change(page, 'fast', 'fast - 100');
  await press(page, 'Save');
  await expect(panel(page).getByRole('status')).toHaveText('Your text is saved. The chart still shows version 1', SLOW);
  // With live prices the row has a dash for as long as the Worker of a busy machine is behind them. The last one gets its answer.
  await page.getByRole('button', { name: 'Stop the prices' }).click();
  await panel(page)
    .getByRole('button', { name: /^line 17: ema\(\)/ })
    .click();
  await expect(monaco(page).locator('.monaco-editor')).toHaveClass(/focused/);
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d$/, SLOW);
});

test('a mistake of a run is shown once, and not sent back and forth', async ({ page }) => {
  // In every frame.
  await page.addInitScript(() => {
    const counted = globalThis as { sent?: string[] };
    const { postMessage } = MessagePort.prototype;
    MessagePort.prototype.postMessage = function (this: MessagePort, message: { type?: string }, ...rest: []) {
      (counted.sent ??= []).push(String(message?.type));
      return postMessage.call(this, message, ...rest);
    };
  });
  await open(page);
  await openMonaco(page);
  await change(page, 'fast', 'fast - 100');
  await press(page, 'Add to chart');
  await expect(panel(page).getByRole('button', { name: /^line 17: ema\(\)/ })).toBeVisible(SLOW);
  await expect(monaco(page).locator('.squiggly-error')).toHaveCount(1);
  await page.waitForTimeout(1000);
  const sent = await Promise.all(
    page.frames().map((frame) => frame.evaluate(() => (globalThis as { sent?: string[] }).sent ?? [])),
  );
  const those = (type: string) => sent.flat().filter((each) => each === type).length;
  expect(those('changed')).toBeGreaterThan(0);
  expect(those('mark')).toBeLessThan(4);
  expect(those('checked')).toBeLessThan(6);
});

test('a menu that is opened while the text gets the focus stays open', async ({ page }) => {
  await open(page);
  await openMonaco(page);
  const list = panel(page).getByRole('button', { name: /^My scripts: / });
  await list.click();
  const sample = page.getByRole('menuitem', { name: 'Strength' });
  // Both in one task, so the frame hears of its focus after the menu has it.
  const both = [await sample.elementHandle(), await list.elementHandle()];
  await page.evaluate((elements) => elements.forEach((each) => (each as HTMLElement).click()), both);
  await expect(monaco(page).locator('.view-lines')).toContainText('rsi', SLOW);
  // Nothing says that nothing more happens.
  await page.waitForTimeout(500);
  await expect(sample).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sample).toHaveCount(0);
});

test('a program runs neither in the page nor in the frame of the text', async ({ page }) => {
  await open(page);
  await openMonaco(page);
  await word(page, 'import').click();
  await page.keyboard.press('Home');
  await page.keyboard.type('try { Object.assign(globalThis, { ran: 1 }) } catch {}');
  await page.keyboard.press('Enter');
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  const ran = await Promise.all(page.frames().map((frame) => frame.evaluate(() => 'ran' in globalThis)));
  expect(ran).toEqual([false, false, false]); // the page, the text, the sandbox around its Workers
});

test('a message of anybody else is not heard, and the frame is empty without our page', async ({ page }) => {
  await open(page);
  await openMonaco(page);
  await page.evaluate(() => {
    const message = { type: 'changed', textId: 1, text: 'not of the trader' };
    window.postMessage({ type: 'ready' }, '*');
    window.postMessage(message, '*');
    const other = document.body.appendChild(document.createElement('iframe'));
    const script = other.contentDocument!.createElement('script');
    script.textContent = `parent.postMessage(${JSON.stringify(message)}, '*')`;
    other.contentDocument!.body.append(script);
  });
  await page.waitForTimeout(500);
  await expect(panel(page)).toContainText('Press Add to chart to see it');
  await press(page, 'Add to chart');
  // Beside the editor its row can stand behind "+1".
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);

  await page.goto('/candlespan-monaco/index.html');
  await page.waitForTimeout(500);
  expect(await page.locator('#editor').innerHTML()).toBe('');
});

test('on a phone a plain field does the same', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole('button', { name: 'New script' }).click();
  const field = panel(page).getByRole('textbox');
  await field.fill((await field.inputValue()).replace("'Trend'", "'Pocket'").replace('sma(slow)', 'sma(slow'));
  await press(page, 'Add to chart');
  await expect(panel(page).getByRole('button', { name: /^line \d+: / })).toBeVisible(SLOW);
  await expect(panel(page)).toContainText('It is not on the chart yet');
  await field.fill((await field.inputValue()).replace('sma(slow', 'sma(slow)'));
  await press(page, 'Save');
  await expect(row(page, 'Pocket')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await expect(page.locator('[data-part=monaco]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('on a small phone the last item of the list of scripts can be scrolled into sight', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await open(page);
  await page.getByRole('button', { name: 'New script' }).click();
  await panel(page)
    .getByRole('button', { name: /^My scripts/ })
    .click();
  const list = page.getByRole('menu', { name: 'My scripts' });
  await list.hover({ position: { x: 100, y: 60 } });
  await page.mouse.wheel(0, 2000);
  await expect(list.getByRole('menuitem').last()).toBeInViewport({ ratio: 1 });
});

test('two tabs change the same script: the second one is asked, and loses nothing', async ({ page, context }) => {
  const other = await context.newPage();
  for (const each of [page, other]) {
    await each.setViewportSize({ width: 390, height: 844 });
    await open(each);
    await each.getByRole('button', { name: 'Edit Two averages' }).click();
  }
  const [mine, theirs] = [page, other].map((each) => panel(each).getByRole('textbox'));
  const text = await mine!.inputValue();
  await mine!.fill(text.replace("'Two averages'", "'Mine'"));
  await theirs!.fill(text.replace("'Two averages'", "'Theirs'"));
  await press(other, 'Save');
  // Not every row has room above a chart that is so small.
  await expect(row(other, 'Theirs')).toHaveCount(1, SLOW);
  // The first tab hears of it, and keeps its text.
  await expect(page.locator('#scripts')).toContainText('Theirs');
  await press(page, 'Save');
  await expect(panel(page).getByRole('status')).toHaveText('Theirs was saved somewhere else');
  await press(page, 'Open that one');
  await expect(mine!).toHaveValue(text.replace("'Two averages'", "'Theirs'"));
  await press(page, 'Undo');
  await expect(mine!).toHaveValue(text.replace("'Two averages'", "'Mine'"));
  await press(page, 'Save');
  await press(page, 'Keep mine as a copy');
  await expect(mine!).toHaveValue(text.replace("'Two averages'", "'Mine'"));
  await press(page, 'Add to chart');
  await expect(row(page, 'Mine')).toHaveCount(1, SLOW);
  await expect(page.locator('#scripts li')).toHaveCount(5);
});

test('the script that somebody else has saved is gone since then: that is said, and there is none to open', async ({
  page,
  context,
}) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);
  const other = await context.newPage();
  await other.setViewportSize({ width: 390, height: 844 });
  await open(other);
  await other.getByRole('button', { name: 'Edit Trend', exact: true }).click();
  const [mine, theirs] = [page, other].map((each) => panel(each).getByRole('textbox'));
  const text = (await mine!.inputValue()).replace("'Trend'", "'Mine'");
  await mine!.fill(text);
  await theirs!.fill(text.replace("'Mine'", "'Theirs'"));
  await press(other, 'Save');
  await expect(page.locator('#scripts')).toContainText('Theirs', SLOW);
  await press(page, 'Save');
  await expect(panel(page).getByRole('status')).toHaveText('Theirs was saved somewhere else');
  await press(other, 'Delete');
  await expect(panel(page).getByRole('status')).toHaveText('This script was deleted somewhere else');
  await expect(panel(page).getByRole('button', { name: 'Open that one' })).toBeHidden();
  await press(page, 'Keep mine as a copy');
  await expect(mine!).toHaveValue(text);
  expect(errors).toEqual([]);
});

test('a text that is not saved is there after a reload, and nobody is asked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.accept();
  });
  const text = panel(page).getByRole('textbox');
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  await text.pressSequentially('/* mine */ ');
  await page.reload();
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  await expect(text).toHaveValue(/^\/\* mine \*\/ import/);
  // Nothing of it is left once it is saved.
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/unsent/')))).toEqual([]);
  expect(dialogs).toEqual([]);
});

test('a text of a tab that was closed arrives in the field that is open already', async ({ page, context }) => {
  const other = await context.newPage();
  for (const each of [other, page]) {
    await each.setViewportSize({ width: 390, height: 844 });
    await open(each);
    await each.getByRole('button', { name: 'New script', exact: true }).click();
  }
  await panel(other).getByRole('textbox').pressSequentially('// mine ');
  await page.reload();
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  // The other tab is still there, so its text stays with it.
  await expect(panel(page).getByRole('textbox')).toHaveValue(/^import/);
  await page.goto('about:blank');
  await other.close();
  await open(page);
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  await expect(panel(page).getByRole('textbox')).toHaveValue(/^\/\/ mine import/);
});

test('where nothing can be kept, the editor says so and the browser asks before the page closes', async ({ page }) => {
  await page.addInitScript(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('/unsent/')) {
        throw new DOMException('Full', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole('button', { name: 'New script', exact: true }).click();
  await expect(panel(page)).toContainText('Your scripts are only in this browser');
  await panel(page).getByRole('textbox').pressSequentially('// mine');
  await expect(panel(page)).toContainText('This text is only on this page until you save it');
  const asked = page.waitForEvent('dialog');
  void page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
});

test('under a strict policy of the page Monaco works, and nothing is refused', async ({ page }) => {
  await page.goto('/test/browser/csp.html?editor');
  await expect(page.locator('[data-part=monaco]')).toBeVisible(SLOW);
  await expect(monaco(page).locator('.view-lines')).toContainText('export', SLOW);
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);
  expect(await page.locator('body').getAttribute('data-violations')).toBeNull();
});

test('the page hears what is opened and closed, also by the trader', async ({ page }) => {
  await page.goto('/test/browser/csp.html?editor');
  const said = page.locator('body');
  await expect(said).toHaveAttribute('data-editor', 'closed: none, open: none, open: new', SLOW);
  // Until Monaco is there the chart still changes its size, and the row leaves the mouse.
  await expect(monaco(page).locator('.view-lines')).toContainText('export', SLOW);
  const stored = page
    .locator('[data-part=legend-row]')
    .filter({ has: page.getByRole('button', { name: /^Edit / }) })
    .first();
  // With its first values the row gets narrower, and the button would leave the mouse in the middle of the click.
  await expect(stored).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await stored.hover({ force: true }); // the chart hears the mouse, not the row
  await stored.getByRole('button', { name: /^Edit / }).click();
  await expect(said).toHaveAttribute('data-editor', 'closed: none, open: none, open: new, open: stored');
  await panel(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(said).toHaveAttribute('data-editor', 'closed: none, open: none, open: new, open: stored, closed: none');
});

test('the public example has marks among its scripts to pick', async ({ page }) => {
  await page.goto('/examples/gallery/script-editor/');
  await panel(page)
    .getByRole('button', { name: /^My scripts: / })
    .click(SLOW);
  await page.getByRole('menuitem', { name: 'Turning points' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Turning points')).toContainText('drawn 5 bars later', SLOW);
});

test('the public example: a script is there again after a reload, in the editor and on the chart', async ({ page }) => {
  await page.goto('/examples/gallery/script-editor/');
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await page.reload();
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
  await expect(panel(page)).toContainText('Version 1');
});
