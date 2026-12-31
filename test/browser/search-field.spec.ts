// The search field with a list of what is in the chart already, alone in the row above the chart.
import { expect, test, type Page } from '@playwright/test';
import type { Entry } from '../../src/controls/search/field.ts';
import type { ShownMatch } from '../../src/controls/search/matches.ts';
import { nextFrame, open } from './chart-setup.ts';
import { css } from './controls-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { answer, ask, asked, field, find, list, matches, searching } from './symbol-search-setup.ts';

declare global {
  interface Window {
    adding: InstanceType<Window['harness']['SearchField']>;
    did: string[]; // what the field has told its owner
  }
}

const SPX: Entry = { key: 'spx', label: 'SPX', color: '#0891a8' };
const NDX: Entry = { key: 'ndx', label: 'NDX', color: '#a8456f' };
const ABC = { symbol: 'ABC', description: 'ABC Inc.' };

const did = (page: Page) => page.evaluate(() => window.did.splice(0));
const status = (page: Page) => page.locator('[data-part=adding] > [role=status]');
const setEntries = (page: Page, entries: readonly Entry[]) =>
  page.evaluate((entries) => window.adding.setEntries(entries), entries);
const lock = (page: Page, reason: string | null) => page.evaluate((reason) => window.adding.lock(reason), reason);
const chosen = (page: Page) =>
  matches(page).evaluateAll((all) => all.flatMap((each) => (each.ariaSelected === 'true' ? [each.textContent] : [])));

/** The field is the first element of the row. A button of the page stands behind the chart. */
async function mountField(
  page: Page,
  {
    entries = [SPX, NDX],
    width = 800,
    polish = false,
  }: { entries?: readonly Entry[]; width?: number; polish?: boolean } = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ entries, width, polish }) => {
      const { harness } = window;
      const server = harness.fakeSearch();
      window.asked = server.asked;
      window.did = [];
      const owner = harness.study('owner', {
        attach(chart) {
          const settings = { ...harness.SEARCH_DEFAULTS, search: server.search, delay: 10 };
          window.adding = new harness.SearchField(
            chart.text,
            settings,
            { part: 'adding', name: 'Indicators' },
            {
              read: (answer) => harness.readMatches(answer, () => null),
              pick: ({ symbol, datafeed }: ShownMatch) => void window.did.push(`pick ${symbol} ${datafeed}`),
              pickEntry: (key) => void window.did.push(`entry ${key}`),
              leave: (how) => void window.did.push(how),
              error: (error) => void window.did.push(String(error)),
            },
          );
          window.adding.setEntries(entries);
          chart.watch(() => window.adding.rest(''));
          chart.addElement('top', window.adding.element);
        },
      });
      const around = document.createElement('dialog');
      document.body.append(around);
      const language = harness.language(polish ? harness.pl : { locale: 'en-US' });
      window.chart = harness.mount({
        bare: true,
        bars: 100,
        width,
        height: 400,
        chart: { modules: [language, owner] },
      });
      around.append(window.chart.box, Object.assign(document.createElement('button'), { textContent: 'After' }));
      around.showModal();
      (document.activeElement as HTMLElement).blur();
      window.did.length = 0;
    },
    { entries, width, polish },
  );
  await nextFrame(page);
}

test('focus opens what is in the chart, nothing is highlighted, and Enter does nothing', async ({ page }) => {
  await mountField(page);
  await expect(field(page)).toHaveAccessibleName('Indicators');
  await expect(list(page)).toBeHidden();
  await field(page).focus();
  await expect(matches(page)).toHaveText(['SPX', 'NDX']);
  await expect(matches(page).first()).toHaveAccessibleName('SPX');
  await expect(status(page)).toHaveText('In the chart: 2');
  await expect(page.getByRole('listbox', { name: 'Indicators' })).toBeVisible();
  await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
  expect(await css(matches(page).first().locator('span'), 'background-color', 'width', 'height')).toEqual([
    'rgb(8, 145, 168)',
    '8px',
    '8px',
  ]);
  expect(await chosen(page)).toEqual([]);
  await page.keyboard.press('Enter');
  expect(await did(page)).toEqual([]);
  await expect(matches(page)).toHaveCount(2);
});

test('Down, Down, Enter gives the key of the second one, and the list closes', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect(await chosen(page)).toEqual(['NDX']);
  await page.keyboard.press('Enter');
  expect(await did(page)).toEqual(['entry ndx']);
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toBeFocused();
  // The arrow and a press open it again.
  await page.keyboard.press('ArrowUp');
  await expect(matches(page)).toHaveCount(2);
  await matches(page).first().click();
  expect(await did(page)).toEqual(['entry spx']);
  await expect(list(page)).toBeHidden();
  await field(page).click();
  await expect(matches(page)).toHaveCount(2);
  await expect(field(page)).toBeFocused();
});

test('a letter closes it and searches, and an empty field has it again', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  await find(page, 'a', [ABC]);
  await expect(matches(page)).toHaveCount(1);
  await expect(status(page)).toHaveText('Matches: 1');
  await page.keyboard.press('Backspace');
  await expect(matches(page)).toHaveText(['SPX', 'NDX']);
  // One that is on its way is not wanted any more.
  await ask(page, 'b');
  await expect(matches(page)).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(matches(page)).toHaveCount(2);
  expect(await asked(page)).toEqual(['a-', 'b-']);
});

test('a pick of a match closes the list, and the empty field keeps the focus for the next one', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  await find(page, 'a', [ABC]);
  await matches(page).first().click();
  expect(await did(page)).toEqual(['pick ABC undefined']);
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toBeFocused();
  await expect(list(page)).toBeHidden();
});

test('entries change while they are open: the highlight stays on its own, and the last one closes the list', async ({
  page,
}) => {
  await mountField(page);
  await field(page).focus();
  await page.keyboard.press('ArrowUp');
  await setEntries(page, [NDX]);
  expect(await chosen(page)).toEqual(['NDX']);
  await expect(status(page)).toHaveText('In the chart: 1');
  await setEntries(page, [SPX]);
  expect(await chosen(page)).toEqual([]);
  await page.keyboard.press('Enter');
  expect(await did(page)).toEqual([]);
  await setEntries(page, []);
  await expect(list(page)).toBeHidden();
  await setEntries(page, [SPX]);
  await expect(list(page)).toBeHidden();
});

test('without entries nothing opens', async ({ page }) => {
  await mountField(page, { entries: [] });
  await field(page).click();
  await page.keyboard.press('ArrowDown');
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveAttribute('aria-expanded', 'false');
});

test('one Escape ends it with a list, with a text and with neither, and a dialog of the page stays open', async ({
  page,
}) => {
  await mountField(page);
  await field(page).focus();
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await find(page, 'a', [ABC]);
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  expect(await did(page)).toEqual(['escape', 'escape', 'escape']);
  await expect(page.locator('dialog')).toHaveAttribute('open');
  // The keys of an input method.
  await field(page).evaluate((input) =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })),
  );
  expect(await did(page)).toEqual([]);
  // An owner that puts the focus elsewhere has not to hear of that.
  await page.evaluate(() => {
    const { did } = window;
    did.push = (...how) => (
      document.querySelector<HTMLElement>('dialog > button')!.focus(),
      Array.prototype.push.apply(did, how)
    );
  });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'After' })).toBeFocused();
  expect(await did(page)).toEqual(['escape']);
});

test('what an Escape breaks off moves the focus: the owner hears of the Escape only', async ({ page }) => {
  await mountField(page);
  await field(page).pressSequentially('ab');
  const index = await searching(page, 'ab');
  await page.evaluate(
    (index) =>
      window.asked[index]!.signal.addEventListener('abort', () => (document.activeElement as HTMLElement).blur()),
    index,
  );
  await page.keyboard.press('Escape');
  expect(await did(page)).toEqual(['escape']);
});

test('the page changes the list in the click on a row: nothing else is picked', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  await list(page).evaluate(
    (list, entries) =>
      list.addEventListener('click', () => window.adding.setEntries(entries), { capture: true, once: true }),
    [NDX, SPX],
  );
  await matches(page).first().click();
  expect((await did(page)).filter((each) => each !== 'entry spx')).toEqual([]);
});

test('Tab leaves it, another window does not', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  await field(page).evaluate((input) => input.dispatchEvent(new FocusEvent('blur')));
  expect(await did(page)).toEqual([]);
  await expect(matches(page)).toHaveCount(2);
  await page.keyboard.press('Tab');
  await expect(field(page)).not.toBeFocused();
  expect(await did(page)).toEqual(['away']);
  await expect(list(page)).toBeHidden();
});

test('locked: the reason stands in the field and in its name, nothing can be typed, and an entry can be picked', async ({
  page,
}) => {
  await mountField(page);
  await lock(page, 'At most 5 symbols');
  await expect(field(page)).toHaveAccessibleName('Indicators, At most 5 symbols');
  await expect(page.locator('[data-part=adding]').getByText('At most 5 symbols')).toBeVisible();
  await field(page).focus();
  await page.keyboard.press('a');
  await expect(field(page)).toHaveValue('');
  await expect(matches(page)).toHaveCount(2);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect([await did(page), await asked(page)]).toEqual([['entry spx'], []]);
  await lock(page, null);
  await expect(field(page)).toHaveAccessibleName('Indicators');
  await expect(page.locator('[data-part=adding]').getByText('Search symbols')).toBeVisible();
  await find(page, 'a', [ABC]);
});

test('locked while a search is on its way: its answer is not wanted, and the list has what is in the chart', async ({
  page,
}) => {
  await mountField(page);
  await field(page).focus();
  const index = await ask(page, 'a');
  await lock(page, 'At most 5 symbols');
  await answer(page, index, [ABC]);
  await nextFrame(page);
  await expect(matches(page)).toHaveText(['SPX', 'NDX']);
  await expect(field(page)).toHaveValue('');
  expect(await asked(page)).toEqual(['a-']);
  // After a pick the list is closed, also if there is no room any more.
  await lock(page, null);
  await find(page, 'b', [ABC]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await lock(page, 'At most 5 symbols');
  await expect(list(page)).toBeHidden();
});

test('"ABC" twice: each has its datafeed behind it', async ({ page }) => {
  await mountField(page);
  await field(page).focus();
  const found = [
    { ...ABC, datafeed: 'stocks' },
    { ...ABC, datafeed: 'indexes' },
  ];
  await page.keyboard.insertText('a');
  await answer(page, await searching(page, 'a'), found);
  await expect(matches(page).nth(0)).toHaveAccessibleName('ABC, ABC Inc., ABC, stocks');
  await expect(matches(page).nth(1)).toHaveAccessibleName('ABC, ABC Inc., ABC, indexes');
  await expect(matches(page).nth(1)).toHaveText('ABCABC Inc.ABCindexes');
  await matches(page).nth(1).click();
  expect(await did(page)).toEqual(['pick ABC indexes']);
});

test('in Polish', async ({ page }) => {
  await mountField(page, { polish: true });
  await field(page).focus();
  await expect(status(page)).toHaveText('Na wykresie: 2');
  await expect(field(page)).toHaveAccessibleName('Wskaźniki');
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test('44 px for every row, 16 px text, and a pick takes the focus out', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    await mountField(page, { width: 390 });
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    // Real only there, see giveFinger.
    if (browserName === 'chromium') {
      expect(coarse).toBe(true);
    }
    await field(page).tap();
    await expect(matches(page)).toHaveCount(2);
    if (coarse) {
      expect(await css(field(page), 'font-size')).toEqual(['16px']);
    }
    for (const row of await matches(page).all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await find(page, 'a', [ABC, { symbol: 'X' }]);
    for (const row of await matches(page).all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await matches(page).first().tap();
    await expect(list(page)).toBeHidden();
    expect(await did(page)).toEqual(['pick ABC undefined', ...(coarse ? ['away'] : [])]);
    if (!coarse) {
      return;
    }
    await expect(field(page)).not.toBeFocused();
    await field(page).tap();
    await matches(page).last().tap();
    expect(await did(page)).toEqual(['entry ndx', 'away']);
  });
});
