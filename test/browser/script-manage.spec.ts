// The scripts of a trader on the page examples/scripts.html: how they are found, renamed and deleted. With the plain field, which is there at once.
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { choiceIn, choose as chooseIn } from './choose.ts';
import { field as inputOf } from './indicators-setup.ts';
import { field, open, panel, press, row, SLOW } from './script-editor-setup.ts';

/** The row lets the mouse through to the chart, which tells it. Without a wait, so it has to be there: a narrow chart folds the rows. */
async function overRow(page: Page, name: string): Promise<void> {
  await expect(row(page, name)).toBeVisible();
  await row(page, name).hover({ force: true });
}
/** The button at the top that has the name of the script. */
const nameOf = (page: Page) => panel(page).getByRole('button', { name: /^My scripts: / });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
});

test('the menu of the indicators begins a new script, and the row of a script opens its text', async ({ page }) => {
  await page.getByRole('button', { name: 'Indicators' }).click();
  await page.getByRole('menuitem', { name: 'New script' }).click();
  await expect(nameOf(page)).toHaveText('Trend');
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 1200, height: 844 });
  await overRow(page, 'Two averages');
  await row(page, 'Two averages')
    .getByRole('button', { name: /^Edit Two averages/ })
    .click();
  await expect(nameOf(page)).toHaveText('Two averages');
});

test('the name is a list of all own scripts, with what is not ready', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await field(page).pressSequentially('// ');
  await nameOf(page).click();
  await expect(page.getByRole('menuitemradio', { name: /Trend/ })).toContainText('not saved');
  await expect(page.getByRole('menuitemradio', { name: /Trend/ })).toBeChecked();
  await page.getByRole('menuitemradio', { name: 'Two averages' }).click();
  await expect(nameOf(page)).toHaveText('Two averages');
  await expect(field(page)).toHaveValue(/Two averages/);
  // What was typed is there again.
  await nameOf(page).click();
  await page.getByRole('menuitemradio', { name: /Trend/ }).click();
  await expect(field(page)).toHaveValue(/^\/\/ import/);
});

test('a script of somebody else can be read, and changed as a copy that has a number while its name is the same', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await nameOf(page).click();
  await expect(page.getByRole('menu')).toContainText('From Anna');
  await page.getByRole('menuitem', { name: 'Ways out' }).click();
  await expect(panel(page).getByRole('status')).toHaveText('Your own copy. The script of Anna stays as it is');
  await expect(field(page)).toHaveValue(/name: 'Ways out'/);
  await nameOf(page).click();
  await page.getByRole('menuitemradio', { name: 'Two averages' }).click();
  await field(page).fill((await field(page).inputValue()).replace("'Two averages'", "'Endless loop'"));
  await press(page, 'Save');
  // The oldest one keeps the name.
  await expect(nameOf(page)).toHaveText('Endless loop', SLOW);
  await nameOf(page).click();
  await expect(page.getByRole('menuitemradio', { name: 'Endless loop (2)' })).toBeVisible();
});

test('an example of the list is a new script, which works as it is', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await nameOf(page).click();
  await page.getByRole('menuitem', { name: 'Strength' }).click();
  await expect(field(page)).toHaveValue(/rsi\(length\)/);
  await press(page, 'Add to chart');
  await expect(row(page, 'Strength')).toHaveText(/\d+\.\d.*\d+\.\d(, late)?$/, SLOW);
  // The one that it began with was not touched, so it is no script of the trader.
  await nameOf(page).click();
  await expect(page.getByRole('menuitemradio', { name: /Trend/ })).toHaveCount(0);
});

test('a choice and a switch of a script are in its settings, and change what it draws', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 844 });
  await page.getByRole('button', { name: 'New script' }).click();
  await nameOf(page).click();
  await page.getByRole('menuitem', { name: 'Average of your choice' }).click();
  await press(page, 'Add to chart');
  const own = row(page, 'Average of your choice');
  await expect(own).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  // Next to the editor the rows are folded.
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await overRow(page, 'Average of your choice');
  await own.getByRole('button', { name: /^Settings of / }).click();
  const form = page.getByRole('dialog', { name: 'Average of your choice' });
  await chooseIn(choiceIn(form, 'Kind'), 'Simple');
  await form.getByRole('switch', { name: 'Only closed bars' }).click();
  // The newest bar is open, so it has no value now.
  await expect(own).not.toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await form.getByRole('switch', { name: 'Only closed bars' }).click();
  await expect(own).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
});

test('a rule between inputs of a script is broken: its settings say it, until the inputs fit again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 844 });
  await page.getByRole('button', { name: 'New script' }).click();
  const source = await field(page).inputValue();
  const rule = "validate: ({ fast, slow }) => (fast < slow ? null : 'Fast has to be below Slow'),";
  await field(page).fill(source.replace('  start({', `  ${rule}\n  start({`));
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await overRow(page, 'Trend');
  await row(page, 'Trend')
    .getByRole('button', { name: /^Settings of / })
    .click();
  const form = page.getByRole('dialog', { name: 'Trend' });
  await inputOf(page, 'Fast').fill('50');
  await expect(form.getByText('Fast has to be below Slow')).toBeVisible(SLOW);
  await inputOf(page, 'Fast').fill('5');
  await expect(form.getByText('Fast has to be below Slow')).toHaveCount(0);
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
});

test('another name: in the text, in the list and in the row of the chart', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit Two averages' }).click();
  await press(page, 'More');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const name = page.getByRole('dialog', { name: 'Rename' }).getByRole('textbox');
  await expect(name).toHaveValue('Two averages');
  await name.fill('Slope');
  await name.press('Enter');
  await expect(panel(page).getByRole('status').first()).toHaveText('Saved. The chart shows this version', SLOW);
  await expect(row(page, 'Slope')).toHaveCount(1);
  await expect(nameOf(page)).toHaveText('Slope');
  await expect(field(page)).toHaveValue(/name: 'Slope'/);
});

test('the Back key of a phone closes the menu, then what stands in place of the text, then the editor. Nothing is lost', async ({
  page,
}) => {
  const back = () => page.evaluate(() => (window as unknown as { onBackKey(): boolean }).onBackKey());
  expect(await back()).toBe(false);
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  const mine = `${await field(page).inputValue()}// mine`;
  await field(page).fill(mine);
  // In the text it could be pressed by mistake.
  await field(page).press('Escape');
  await press(page, 'Earlier versions');
  await expect(field(page)).toBeHidden();
  await press(page, 'More');
  expect(await back()).toBe(true);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(field(page)).toBeHidden();
  expect(await back()).toBe(true);
  await expect(field(page)).toBeFocused();
  expect(await back()).toBe(true);
  await expect(panel(page)).toHaveCount(0);
  expect(await back()).toBe(false);
  await page.getByRole('button', { name: 'Edit Trend', exact: true }).click();
  await expect(field(page)).toHaveValue(mine);
});

test('an earlier version is looked at and restored, also after a reload, and a text that was not saved is not lost', async ({
  page,
}) => {
  const status = panel(page).getByRole('status');
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await press(page, 'Earlier versions');
  await expect(status.filter({ hasText: 'There is no earlier version yet' })).toBeVisible();
  await press(page, 'Back to the script');
  const first = await field(page).inputValue();
  await field(page).fill(first.replace("name: 'Trend'", "name: 'Second'"));
  await press(page, 'Save');
  await expect(row(page, 'Second')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await page.reload();
  await page.getByRole('button', { name: 'Edit Second' }).click();
  await field(page).fill(first.replace("name: 'Trend'", "name: 'Third'"));
  await press(page, 'Earlier versions');
  await expect(page.getByRole('region', { name: 'Version 1' })).toHaveText(first);
  await press(page, 'Restore');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await expect(field(page)).toHaveValue(first);
  await press(page, 'Earlier versions');
  await expect(panel(page).getByRole('list', { name: 'Earlier versions' }).getByRole('button')).toHaveText([
    /^Version 3, /,
    /^Version 2, /,
    /^Version 1, /,
  ]);
  await expect(page.getByRole('region', { name: 'Version 3' })).toContainText("name: 'Third'");
  await panel(page)
    .getByRole('button', { name: /^Version 2, / })
    .click();
  await expect(page.getByRole('region', { name: 'Version 2' })).toContainText("name: 'Second'");
});

test('deleted at once, the row says so, and "Undo" brings it back into the row', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await press(page, 'Delete');
  await expect(panel(page)).toContainText('Trend deleted');
  await expect(row(page, 'Trend')).toHaveText(/no longer in your scripts$/);
  await press(page, 'Undo');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  await expect(panel(page)).not.toContainText('Trend deleted');
  await page.reload();
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
});

test('deleted in another tab: the row here has no value any more and says why, and takes it back', async ({
  page,
  context,
}) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  const other = await context.newPage();
  await open(other);
  await other.getByRole('button', { name: 'Edit Trend', exact: true }).click();
  await press(other, 'Delete');
  await expect(row(page, 'Trend')).toHaveText(/no longer in your scripts$/);
  await press(other, 'Undo');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
});

async function choose(page: Page, name: string, text: string): Promise<void> {
  await nameOf(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Import' }).click();
  await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
}

async function exported(page: Page, press: () => Promise<void>): Promise<{ name: string; text: string }> {
  const waiting = page.waitForEvent('download');
  await press();
  const file = await waiting;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Firefox has no phones to try it with');

  test('the text takes the whole window while one writes, and a press on "Save" finds its button', async ({ page }) => {
    const place = () =>
      panel(page).evaluate((element) => [
        element.getBoundingClientRect().top,
        element.getBoundingClientRect().height,
        element.matches(':popover-open'),
      ]);
    await page.getByRole('button', { name: 'New script' }).tap();
    // The chart stays in sight until somebody types.
    await expect(field(page)).toBeVisible();
    await page.waitForTimeout(400);
    expect((await place())[2]).toBe(false);
    await field(page).tap();
    await expect.poll(place).toEqual([0, 844, true]);
    await panel(page).getByRole('button', { name: 'Add to chart' }).tap();
    await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
    // Safari leaves the focus in the text.
    await field(page).blur();
    await expect.poll(async () => (await place())[2]).toBe(false);
    expect((await place())[1]).toBeLessThan(600);

    // What came out of a save stands above the text, with its line beside it.
    await field(page).fill((await field(page).inputValue()).replace('sma(slow)', 'nope(slow)'));
    await panel(page).getByRole('button', { name: 'Save', exact: true }).tap();
    const problem = panel(page).getByRole('button', { name: /^line \d+: .*nope/ });
    await expect(problem).toBeVisible(SLOW);
    const top = (of: Locator) => of.evaluate((element) => element.getBoundingClientRect().top);
    expect(await top(problem)).toBeLessThan(await top(field(page)));
    expect(
      await panel(page).evaluate((element) =>
        [...element.querySelectorAll('button')].every((each) => each.getBoundingClientRect().right <= innerWidth),
      ),
    ).toBe(true);
  });
});

test('a new line begins as far in as the one before, and further in behind a bracket', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await field(page).fill('');
  await field(page).pressSequentially('script({\nplots: 1,\nstart() {\nlast');
  await expect(field(page)).toHaveValue('script({\n  plots: 1,\n  start() {\n    last');
  await field(page).press('ControlOrMeta+z');
  await expect(field(page)).not.toHaveValue(/last/);
});

test('one script as a file, and a file with one script: it is opened and nothing of it has run', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit Two averages' }).click();
  const { name, text } = await exported(page, async () => {
    await press(page, 'More');
    await page.getByRole('menuitem', { name: 'Export' }).click();
  });
  expect([name, text]).toEqual(['two-averages.ts', await field(page).inputValue()]);
  await choose(page, 'any.ts', text.replace("'Two averages'", "'From a file'"));
  await expect(nameOf(page)).toHaveText('From a file');
  await expect(panel(page)).toContainText('A script from another person runs in a sandbox');
  await expect(panel(page)).toContainText('not saved');
  await press(page, 'Add to chart');
  await expect(row(page, 'From a file')).toHaveCount(1, SLOW);
});

test('all scripts as one file: another browser sees each text first, stores them with one press, and takes that back with one', async ({
  page,
  browser,
}) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveCount(1, SLOW);
  const all = await exported(page, async () => {
    await nameOf(page).click();
    await page.getByRole('menuitem', { name: 'Export all' }).click();
  });
  expect(all.name).toBe('scripts.json');
  const { scripts } = JSON.parse(all.text) as { scripts: { name: string; source: string }[] };
  const count = scripts.length;
  const text = JSON.stringify({
    ...JSON.parse(all.text),
    scripts: [
      ...scripts,
      { name: 'Empty', source: '' },
      { name: 'Slope', source: scripts.at(-1)!.source.replace("'Trend'", "'Slope'") },
    ],
  });

  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await open(other);
  await other.getByRole('button', { name: 'New script' }).click();
  await choose(other, all.name, text);
  const view = other.locator('[data-part=script-import]');
  // Those that come with the page are there already, and the trader's own two are not.
  await expect(view.getByRole('listitem').filter({ hasText: 'already there' })).toHaveCount(count - 1);
  await expect(view.getByRole('listitem').filter({ hasText: 'it cannot be read' })).toHaveCount(1);
  await expect(view).toContainText('A script from another person runs in a sandbox');
  await view.getByRole('button', { name: 'Slope' }).click();
  await expect(view.getByRole('region', { name: 'Slope' })).toContainText("name: 'Slope'");
  await expect(other.locator('#scripts')).not.toContainText('Slope');
  await view.getByRole('button', { name: 'Import (2)' }).click();
  await expect(view.getByRole('status')).toHaveText('Imported: 2', SLOW);
  await expect(other.locator('#scripts')).toContainText('Slope');
  await view.getByRole('button', { name: 'Close' }).click();
  await expect(field(other)).toBeVisible();
  const news = panel(other).getByText('Imported: 2').filter({ visible: true });
  await expect(news).toHaveCount(1);
  await press(other, 'Undo');
  await expect(other.locator('#scripts')).not.toContainText('Slope');
  await expect(other.locator('#scripts')).not.toContainText('Trend');
  await expect(news).toHaveCount(0);
  await other.context().close();
});

test('a file without scripts says so', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await choose(page, 'photo.json', '{}');
  await expect(page.locator('[data-part=script-import]')).toContainText('There are no scripts in this file');
});

test('that they are only in this browser: a press says why it matters and asks to keep them, and all go into a file', async ({
  page,
}) => {
  await page.evaluate(() => {
    // Firefox asks the trader, and an answer can take forever.
    StorageManager.prototype.persist = () => ((document.body.dataset.asked = 'yes'), new Promise(() => {}));
  });
  await page.getByRole('button', { name: 'New script' }).click();
  const why = panel(page).getByRole('button', { name: 'Your scripts are only in this browser' });
  const reason = panel(page).getByText('The browser can delete them');
  await expect(why).toHaveAttribute('aria-expanded', 'false');
  await expect(reason).toBeHidden();
  await expect(page.locator('body')).not.toHaveAttribute('data-asked');
  await why.click();
  await expect(reason).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-asked', 'yes');
  const all = await exported(page, () => press(page, 'Export all'));
  const { length } = (JSON.parse(all.text) as { scripts: unknown[] }).scripts;
  await expect(panel(page)).toContainText(`Exported: ${length}`);
  await field(page).pressSequentially('// ');
  await expect(panel(page)).not.toContainText('Exported');
});

test('a default that is changed in the text leaves what was set in the form, and an error has a way back', async ({
  page,
}) => {
  const replace = async (what: string, by: string) => {
    const now = await field(page).inputValue();
    expect(now).toContain(what);
    await field(page).fill(now.replace(what, by));
  };
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  // Next to the editor the rows are folded, and on a phone too.
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 1200, height: 844 });
  await overRow(page, 'Trend');
  await row(page, 'Trend')
    .getByRole('button', { name: /^Settings of / })
    .click();
  await inputOf(page, 'Fast').fill('12');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Edit Trend', exact: true }).click();
  await replace('default: 10', 'default: 9');
  await press(page, 'Save');
  await expect(panel(page)).toContainText('Saved. The chart shows this version. On this chart Fast stays at 12', SLOW);
  const works = await field(page).inputValue();

  await replace('quick(bar.close)', 'quick(bar.nothing.close)');
  await press(page, 'Save');
  await expect(panel(page)).toContainText('The chart still shows version 2', SLOW);
  await press(page, 'Go back to version 2');
  await expect(field(page)).toHaveValue(works);
  await expect(panel(page)).toContainText('Version 4', SLOW);
  await expect(panel(page).getByRole('button', { name: /^Go back/ })).toHaveCount(0);
});

test('a broker has a server since today: the scripts of the browser are there too, once, and go from both places with one "Delete"', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  for (let visit = 0; visit < 2; visit++) {
    await page.goto('/examples/scripts.html?server');
    await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
  }
  await expect(page.locator('#scripts').getByRole('button', { name: 'Edit Trend' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Edit Trend' }).first().click();
  await expect(panel(page)).toContainText('Version 1');
  // Neither all of them, nor one that waits.
  await expect(
    panel(page)
      .getByText(/only in this browser/i)
      .filter({ visible: true }),
  ).toHaveCount(0);
  await press(page, 'Delete');
  await expect(panel(page)).toContainText('Trend deleted');
  await page.goto('/examples/scripts.html');
  await expect(row(page, 'Two averages')).toHaveText(/\d\.\d\d(, late)?$/, { timeout: 20_000 });
  await expect(row(page, 'Trend')).toHaveText(/not in this browser, perhaps on another device$/);
});

test('what the keyboard has reached has a line around it: a function, a problem, a version, a found script and its text', async ({
  page,
}) => {
  /** After a key, what gets the focus is marked as if Tab had brought it there. */
  const isMarked = async (part: Locator) => {
    await expect(part).toHaveCSS('outline-style', 'none');
    await page.keyboard.press('Tab');
    await part.focus();
    await expect(part).toHaveCSS('outline-style', 'solid');
    await part.blur();
    await expect(part).toHaveCSS('outline-style', 'none');
  };
  const inPanel = (name: RegExp) => panel(page).getByRole('button', { name }).first();
  await page.getByRole('button', { name: 'New script' }).click();
  await press(page, 'Functions');
  await isMarked(inPanel(/^sma\(/));
  await press(page, 'Back to the script');
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  const first = await field(page).inputValue();
  await field(page).fill(first.replace('sma(slow)', 'nope(slow)'));
  await press(page, 'Save');
  await expect(inPanel(/^line \d+: .*nope/)).toBeVisible(SLOW);
  await isMarked(inPanel(/^line \d+: .*nope/));
  await press(page, 'Earlier versions');
  const version = inPanel(/^Version 1, /);
  await expect(version).toHaveAttribute('aria-current', 'true');
  const fill = () => version.evaluate((each) => getComputedStyle(each).backgroundColor);
  const picked = await fill();
  await isMarked(version);
  // It is still the one whose text is shown.
  expect(await fill()).toBe(picked);
  await isMarked(page.getByRole('region', { name: 'Version 1' }));
  await press(page, 'Back to the script');
  const scripts = ['Slope', 'Range'].map((name) => ({ name, source: first.replace('Trend', name) }));
  await choose(page, 'scripts.json', JSON.stringify({ type: 'candlespan scripts', version: 1, scripts }));
  await isMarked(inPanel(/^Slope$/));
});

test('Ctrl and S saves with a Russian keyboard too, and the browser does not ask where to keep the page', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'New script' }).click();
  const isTaken = await field(page).evaluate(
    (each) =>
      !each.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ы', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
  );
  expect(isTaken).toBe(true);
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
});
