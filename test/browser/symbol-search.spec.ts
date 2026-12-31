// The symbol search: what the trader does, and which symbol the chart shows then.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { shown } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import {
  AAPL,
  answer,
  ask,
  asked,
  field,
  find,
  list,
  matches,
  mountSearch,
  MSFT,
  searching,
  status,
  symbol,
  XETRA,
} from './symbol-search-setup.ts';

test('type, arrow down, Enter: the chart shows that symbol, onChange tells the page', async ({ page }) => {
  await mountSearch(page);
  await expect(field(page)).toHaveValue('TSLA');
  await field(page).focus();
  await page.keyboard.type('aa');
  await answer(page, await searching(page, 'aa'), [AAPL, XETRA, MSFT]);
  await expect(matches(page)).toHaveText(['AAPLNASDAQApple Inc.', 'AAPLXETRAApple Inc.', 'MSFTNASDAQMicrosoft']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  // The unique symbol, and not the name.
  expect(await symbol(page)).toBe('XETRA:AAPL');
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveValue('AAPL');
  await expect(field(page)).toBeFocused();
  expect(await page.evaluate(() => window.states.at(-1)!.info?.id)).toBe('XETRA:AAPL');
  expect(await page.evaluate(() => window.chart.feed.calls.filter((call) => call.startsWith('resolve')))).toEqual([
    'resolve NASDAQ:TSLA',
    'resolve XETRA:AAPL',
  ]);
  // The next letter replaces the name.
  await page.keyboard.type('m');
  await expect(field(page)).toHaveValue('m');
  expect(await errors(page)).toEqual([]);
});

test('a name that is typed out is taken with Enter, also before the answer. Two of that name are not', async ({
  page,
}) => {
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'aapl', [AAPL, XETRA, MSFT]);
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
  await page.keyboard.press('ControlOrMeta+A');
  await find(page, 'msft', [AAPL, MSFT]);
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:MSFT');
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveValue('MSFT');
  const next = await ask(page, 'xetra:aapl');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:MSFT');
  await answer(page, next, [AAPL, XETRA]);
  await expect.poll(() => symbol(page)).toBe('XETRA:AAPL');
  // Whoever types on has not meant it.
  const first = await ask(page, 'msft');
  await page.keyboard.press('Enter');
  const second = await ask(page, 'x');
  await answer(page, first, [MSFT]);
  await answer(page, second, [MSFT]);
  await expect(matches(page)).toHaveCount(1);
  expect(await symbol(page)).toBe('XETRA:AAPL');
});

test('a click picks the match under it, also the symbol that the chart has already', async ({ page }) => {
  await mountSearch(page);
  for (const found of [MSFT, MSFT, AAPL]) {
    await field(page).click();
    await nextFrame(page);
    await find(page, 'text', [XETRA, found]);
    // The press has selected the name, so the first letter replaced it.
    await expect(field(page)).toHaveValue('text');
    await matches(page).nth(1).click();
    expect(await symbol(page)).toBe(found.symbol);
    await expect(field(page)).toHaveValue(found.name!);
    await expect(list(page)).toBeHidden();
  }
});

test('Enter before the answer for the current text does nothing', async ({ page }) => {
  await mountSearch(page);
  const sent = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        // The chart may stand in a form of the page.
        const form = document.createElement('form');
        window.chart.box.replaceWith(form);
        form.append(window.chart.box);
        form.addEventListener('submit', (event) => (event.preventDefault(), resolve(true)));
        window.addEventListener('done', () => resolve(false));
      }),
  );
  await field(page).focus();
  await page.keyboard.press('Enter');
  await find(page, 'aa');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  // A new letter: the matches are those of another text now.
  await page.keyboard.press('p');
  await expect(matches(page)).toHaveCount(0);
  for (const key of ['Enter', 'ArrowDown', 'Enter']) {
    await page.keyboard.press(key);
  }
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
  await expect(field(page)).toHaveValue('aap');
  // Nor does one that comes with the answer, before anything is highlighted.
  await expect.poll(() => asked(page)).toEqual(['aa-', 'aap']);
  await answer(page, 1, [AAPL]);
  await expect(matches(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
  await page.evaluate(() => void window.dispatchEvent(new Event('done')));
  expect(await sent).toBe(false);
});

test('answers in the wrong order', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await ask(page, 'a');
  await ask(page, 'a');
  expect(await asked(page)).toEqual(['a-', 'aa']);
  await answer(page, 1, [XETRA]);
  await expect(matches(page)).toHaveCount(1);
  await answer(page, 0, [MSFT, AAPL]);
  await nextFrame(page);
  await expect(matches(page)).toHaveText([/XETRA/]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('XETRA:AAPL');
});

test('no matches: "No symbols found"; a failed search: "Search failed" and one onError', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await answer(page, await ask(page, 'x'), []);
  await expect(list(page)).toHaveText('No symbols found');
  await expect(status(page)).toHaveText('No symbols found');
  expect(await errors(page)).toEqual([]);
  const failed = await ask(page, 'y');
  await expect(list(page)).toHaveText('Loading');
  await page.evaluate((failed) => window.asked[failed]!.fail(new Error('503')), failed);
  await expect(list(page)).toHaveText('Search failed');
  await expect(status(page)).toHaveText('Search failed');
  expect(await errors(page)).toEqual(['module-error Module "symbolSearch": 503']);
  // The module goes on, and an arrow asks for the same text again.
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => asked(page)).toEqual(['x-', 'xy-', 'xy']);
  await answer(page, 2, [MSFT]);
  await expect(matches(page)).toHaveCount(1);
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
});

test('a Back key of a phone closes the list, and then nothing is open', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'aa');
  const closeTop = () => page.evaluate(() => window.chart.chart.closeTop());
  expect(await closeTop()).toBe(true);
  await expect(list(page)).toBeHidden();
  expect(await closeTop()).toBe(false);
});

test('Escape closes the list, a second one brings the current symbol back', async ({ page }) => {
  await mountSearch(page);
  // Whether each Escape that reached the page was used here. A dialog around the chart may close with the others.
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Object.assign(window, { seen });
    document.addEventListener('keydown', (event) => void (event.key === 'Escape' && seen.push(event.defaultPrevented)));
  });
  await field(page).focus();
  await find(page, 'aa');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(field(page)).toHaveValue('aa');
  await page.keyboard.press('Enter');
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('TSLA');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('TSLA');
  expect(await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).toEqual([true, true, false]);
  // It also calls off a search, and an arrow starts it again.
  await ask(page, 'm');
  await page.keyboard.press('Escape');
  expect(await asked(page)).toEqual(['aa-', 'm-']);
  await answer(page, 1, [MSFT]);
  await nextFrame(page);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => asked(page)).toEqual(['aa-', 'm-', 'm']);
  // Also for the name itself, which can be on several exchanges.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('TSLA');
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await asked(page)).at(-1)).toBe('TSLA');
});

test('the field shows the name of the current symbol, also after update() from outside, but never overwrites typing', async ({
  page,
}) => {
  await mountSearch(page);
  const show = (symbol: string) => page.evaluate((symbol) => window.chart.chart.update({ symbol }), symbol);
  await expect(field(page)).toHaveValue('TSLA');
  await show('NASDAQ:MSFT');
  await expect(field(page)).toHaveValue('MSFT');
  // One that cannot be resolved has no name.
  await show('GONE');
  await expect(page.locator('[data-part=message] > div')).toHaveText('Unknown symbol');
  await expect(field(page)).toHaveValue('GONE');

  await field(page).focus();
  await find(page, 'aap');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowLeft');
  await show('NASDAQ:NVDA');
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.info?.id)).toBe('NASDAQ:NVDA');
  await page.evaluate(async () => {
    const { chart, feed, setLook } = window.chart;
    feed.emit(window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
    feed.disconnect();
    setLook({ theme: 'light', locale: 'de' });
    window.searchApi.update({ placeholder: 'Other', limit: 5 });
    chart.reload();
    chart.update({ interval: '1h' });
  });
  await nextFrame(page);
  await expect(field(page)).toHaveValue('aap');
  expect(await field(page).evaluate((input: HTMLInputElement) => input.selectionStart)).toBe(2);
  await expect(matches(page).first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('NVDA');
  // Whoever leaves the field without picking gets the symbol of the chart too.
  await ask(page, 'x');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(field(page)).toHaveValue('NVDA');
  await expect(list(page)).toBeHidden();
  expect((await asked(page)).at(-1)).toBe('x-');
});

test('another window that takes the focus does not end the typing', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await find(page, 'aa');
  // The field stays the active element then.
  await field(page).evaluate((input) => {
    input.dispatchEvent(new FocusEvent('blur'));
    input.dispatchEvent(new FocusEvent('focus'));
  });
  await expect(matches(page)).toHaveCount(3);
  await expect(field(page)).toHaveValue('aa');
  expect(await field(page).evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!)).toBe(0);
});

test('markup in a name or description stays text', async ({ page }) => {
  await mountSearch(page);
  const evil = '<img src=x onerror="window.hacked=1">';
  await field(page).focus();
  await find(page, 'a', [{ symbol: evil, name: evil, description: evil, exchange: evil }]);
  await expect(matches(page)).toHaveText([evil + evil + evil]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveValue(evil);
  await expect(page.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
});

test('an answer that is no list, or with items without a symbol', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  await answer(page, await ask(page, 'a'), { items: [AAPL] });
  await expect(list(page)).toHaveText('Search failed');
  await answer(page, await ask(page, 'b'), [{ name: 'A' }, MSFT, null]);
  await expect(matches(page)).toHaveText([/MSFT/]);
  expect(await errors(page)).toEqual([
    'module-error Module "symbolSearch": The answer of "search" is no list',
    'module-error Module "symbolSearch": 2 of 3 matches have no "symbol"',
  ]);
});

test('typing, scrolling and pressing in the field and the list never reach the chart', async ({ page }) => {
  await mountSearch(page);
  await field(page).focus();
  const before = await shown(page);
  await page.keyboard.type('a+-=');
  await answer(
    page,
    await searching(page, 'a+-='),
    Array.from({ length: 40 }, (_, i) => ({ symbol: `S${i}` })),
  );
  await expect(matches(page)).toHaveCount(40);
  for (const key of ['ArrowLeft', 'ArrowRight', 'End', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.press(key);
  }
  const box = (await list(page).boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.getByRole('listbox').evaluate((each) => each.scrollTop)).toBeGreaterThan(0);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 150, { steps: 4 });
  await page.mouse.up();
  expect(await shown(page)).toEqual(before);
  await expect(field(page)).toBeFocused();
  expect(await symbol(page)).toBe('NASDAQ:TSLA');
});

test('the module leaves, or the chart, while a search runs: it is aborted, and nothing is reported', async ({
  page,
}) => {
  for (const leave of ['module', 'chart'] as const) {
    await mountSearch(page);
    await field(page).focus();
    await ask(page, 'a');
    const seen = await page.evaluate(async (leave) => {
      const { chart, api } = { ...window.chart, api: window.searchApi };
      const { signal, fail } = window.asked[0]!;
      if (leave === 'chart') {
        chart.destroy();
      } else {
        chart.update({ modules: [] });
      }
      const { aborted } = signal;
      fail(new Error('late'));
      api.open();
      api.update({ delay: 5 });
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        aborted,
        asked: window.asked.length,
        left: document.querySelectorAll('[data-part=symbol-search]').length,
      };
    }, leave);
    expect(seen).toEqual({ aborted: true, asked: 1, left: 0 });
    expect(await errors(page)).toEqual([]);
  }
});

test('two charts share the module: each has its own field, list and ids', async ({ page }) => {
  await mountSearch(page);
  await page.evaluate(() => {
    window.charts = [window.harness.mount({ chart: { symbol: 'OTHER', modules: [window.searchModule] } })];
  });
  await field(page).first().focus();
  await find(page, 'aa');
  await expect(page.getByRole('listbox')).toHaveCount(1);
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('[role=combobox]')].map((each) => each.getAttribute('aria-controls')),
  );
  expect(new Set(ids).size).toBe(2);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => [window.chart, window.charts[0]!].map(({ chart }) => chart.state.symbol))).toEqual([
    'NASDAQ:AAPL',
    'OTHER',
  ]);
});
