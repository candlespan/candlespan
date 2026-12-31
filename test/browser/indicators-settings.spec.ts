import { expect, test, type Page } from '@playwright/test';
import { moreList, nextFrame, openList } from './chart-setup.ts';
import { pickColor } from './choose.ts';
import {
  button,
  chartRoot,
  expectedAverage,
  field,
  form,
  isInside,
  item,
  menuButton,
  mountIndicators,
  names,
  openForm,
  saved,
  setLook,
} from './indicators-setup.ts';
import { shown } from './input-setup.ts';
import { errors, picture, rows } from './modules-setup.ts';

const legend = async (page: Page) => {
  await nextFrame(page);
  return (await rows(page))[0];
};

test('the average is drawn with the new length in the next frame', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma', inputs: { length: 50 } }]);
  const [fifty, average] = [await picture(page), await expectedAverage(page, 50)];
  await mountIndicators(page, [{ id: 'sma' }]);
  expect(await picture(page)).not.toBe(fifty);
  await openForm(page, 'SMA 20');
  await field(page, 'Length').fill('50');
  await nextFrame(page);
  expect(await picture(page)).toBe(fifty);
  expect(await legend(page)).toBe(`SMA 50${average}`);
  expect(await saved(page)).toEqual(['sma 50']);
});

test('the field is cleared, then 5, then 50: the last good one, 5 and 50 are drawn', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  const averages = Object.fromEntries(
    await Promise.all([20, 5, 50].map(async (n) => [n, await expectedAverage(page, n)])),
  );
  await openForm(page, 'SMA 20');
  await page.keyboard.press('Backspace');
  await expect(field(page, 'Length')).toHaveValue('');
  await expect(field(page, 'Length')).toHaveAccessibleDescription('Not a number');
  expect(await legend(page)).toBe(`SMA 20${averages[20]}`);
  await page.keyboard.type('5');
  await expect(field(page, 'Length')).toHaveAccessibleDescription('');
  expect(await legend(page)).toBe(`SMA 5${averages[5]}`);
  await page.keyboard.type('0');
  expect(await legend(page)).toBe(`SMA 50${averages[50]}`);
  expect(await saved(page)).toEqual(['sma 5', 'sma 50']);
  expect(await errors(page)).toEqual([]);
  expect(await page.evaluate(() => window.chart.chart.state)).toMatchObject({ status: 'ready', live: true });
});

test('0, 2.5, 501 and letters: each with a reason, the drawn length stays, and another field still works', async ({
  page,
}) => {
  // A color in capitals, which its field shows in small letters.
  await mountIndicators(page, [{ id: 'sma', inputs: { color: '#FF8800' } }]);
  await openForm(page, 'SMA 20');
  const length = field(page, 'Length');
  await expect(length).toHaveAttribute('aria-invalid', 'false');
  const inputs = () => page.evaluate(() => window.api.active[0]!.inputs);
  const before = await picture(page);
  for (const [typed, reason] of [
    ['0', 'At least 1'],
    ['2.5', 'Whole numbers only'],
    ['501', 'At most 500'],
    ['abc', 'Not a number'],
    ['1 000', 'Not a number'],
  ] as const) {
    await length.fill(typed);
    await expect(length).toHaveAccessibleDescription(reason);
    await expect(length).toHaveAttribute('aria-invalid', 'true');
    await expect(form(page).getByText(reason)).toBeVisible();
    expect(await names(page)).toEqual(['SMA 20']);
  }
  expect(await picture(page)).toBe(before);
  expect(await saved(page)).toEqual([]);

  // The other fields go on, and the wrong one keeps its text and its reason.
  await page.evaluate(() => {
    const counted = Object.assign(window, { writes: 0 });
    const observer = new MutationObserver((changes) => {
      // The code of a color is no news.
      counted.writes += changes.filter(
        ({ target }) =>
          target.parentElement!.closest('[aria-live], [role=alert]') ||
          (target as Element).matches('[aria-live], [role=alert]'),
      ).length;
    });
    observer.observe(document.querySelector('[role=dialog]')!, { childList: true, subtree: true });
  });
  await field(page, 'Line width').fill('2');
  expect(await inputs()).toEqual({ length: 20, color: '#FF8800', width: 2 });
  await pickColor(field(page, 'Color'), '#ff00ff');
  // A reason that is written again is read out again.
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBe(0);
  await expect(length).toHaveValue('1 000');
  await expect(length).toHaveAccessibleDescription('Not a number');
  expect(await inputs()).toEqual({ length: 20, color: '#ff00ff', width: 2 });
  expect(await saved(page)).toEqual(['sma 20', 'sma 20']);
  expect(await errors(page)).toEqual([]);
});

test('2,5 is the same as 2.5', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await openForm(page, 'SMA 20');
  await field(page, 'Line width').fill('2,5');
  await expect(field(page, 'Line width')).toHaveAttribute('aria-invalid', 'false');
  expect(await page.evaluate(() => window.api.active[0]!.inputs.width)).toBe(2.5);
  await field(page, 'Line width').fill(' 2.50 ');
  await expect(field(page, 'Line width')).toHaveValue(' 2.50 ');
  // The same number is no change.
  expect(await saved(page)).toHaveLength(1);
});

test('the keyboard of a phone has what the input takes: digits, a point, and a minus only where it can be typed', async ({
  page,
}) => {
  await mountIndicators(page);
  await page.evaluate(() => {
    const { defineIndicator, sma } = window.harness;
    const number = { type: 'number', label: 'Factor', default: 2 } as const;
    const inputs = { ...sma.inputs, offset: { ...number, label: 'Offset', min: -5 }, factor: number };
    window.api.update({ available: [defineIndicator({ ...sma, inputs } as never)] });
    window.api.add({ id: 'sma' });
  });
  await nextFrame(page);
  await openForm(page, 'SMA 20 2 2');
  const modes = await form(page)
    .locator('input')
    .evaluateAll((all) => (all as HTMLInputElement[]).map(({ type, inputMode }) => [type, inputMode]));
  expect(modes).toEqual([
    ['text', 'numeric'],
    ['text', 'decimal'],
    ['text', 'text'],
    ['text', 'text'],
  ]);
  await field(page, 'Offset').fill('-1,5');
  expect(await names(page)).toEqual(['SMA 20 -1.5 2']);
});

test('in Polish: button, list, form and reasons. Switching while the form is open keeps what was typed', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'macd' }], { polish: true, light: true });
  await menuButton(page).click();
  await expect(page.getByRole('menu', { name: 'Wskaźniki' })).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Ustawienia MACD 12 26 9').focus();
  await page.keyboard.press('Enter');
  const fast = field(page, 'Długość szybkiej średniej');
  await fast.fill('30');
  await expect(fast).toHaveAccessibleDescription('Szybka średnia musi być krótsza niż wolna');
  await field(page, 'Długość sygnału').fill('0');
  await expect(field(page, 'Długość sygnału')).toHaveAccessibleDescription('Co najmniej 1');
  await expect(button(page, 'Przywróć domyślne')).toBeVisible();
  await expect(button(page, 'Zamknij')).toBeVisible();

  const signal = await field(page, 'Długość sygnału').elementHandle();
  await signal!.evaluate((each) => (each as HTMLInputElement).setSelectionRange(0, 1));
  await setLook(page, {});
  await expect(field(page, 'Fast length')).toHaveValue('30');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription('The fast length has to be below the slow one');
  await expect(field(page, 'Signal length')).toHaveValue('0');
  await expect(field(page, 'Signal length')).toHaveAccessibleDescription('At least 1');
  await expect(field(page, 'Signal length')).toBeFocused();
  expect(await signal!.evaluate((each) => (each as HTMLInputElement).selectionEnd)).toBe(1);
  await expect(button(page, 'Reset')).toBeVisible();
  await expect(button(page, 'Close')).toBeVisible();
  await expect(form(page)).toHaveCSS('background-color', 'rgba(27, 28, 31, 0.42)');
  expect(await names(page)).toEqual(['MACD 12 26 9']);
  expect(await saved(page)).toEqual([]);
});

test('MACD, fast 30 with slow 26: the reason is shown once and nothing changes, until slow is longer too', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'macd' }]);
  await openForm(page, 'MACD 12 26 9');
  const before = await picture(page);
  const reason = 'The fast length has to be below the slow one';
  await field(page, 'Fast length').fill('30');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription(reason);
  await expect(form(page).getByText(reason)).toHaveCount(1);
  await nextFrame(page);
  expect(await picture(page)).toBe(before);
  expect(await saved(page)).toEqual([]);
  // What the rule says nothing about goes on, and the reason stays where it is.
  await field(page, 'MACD line width').fill('3');
  expect(await saved(page)).toEqual(['macd 12']);
  await field(page, 'MACD line width').fill('x');
  await field(page, 'Signal length').fill('5');
  expect(await names(page)).toEqual(['MACD 12 26 5']);
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription(reason);
  await expect(form(page).getByText(reason)).toHaveCount(1);
  // Both together are allowed, and are one change.
  await field(page, 'Slow length').fill('40');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription('');
  expect(await names(page)).toEqual(['MACD 30 40 5']);
  // The width 3, back again for the x, the signal, and both lengths.
  expect(await saved(page)).toEqual(['macd 12', 'macd 12', 'macd 12', 'macd 30']);
});

test('Reset brings back the defaults and calls onChange once', async ({ page }) => {
  await mountIndicators(page, [{ id: 'macd', inputs: { fast: 5, slow: 9, macdColor: '#ff00ff' } }]);
  await openForm(page, 'MACD 5 9 9');
  await field(page, 'Fast length').fill('x');
  await button(page, 'Reset').click();
  // The mark of the focus is for the keyboard. In Safari a click does not even give the focus.
  await expect(button(page, 'Reset')).toHaveCSS('outline-style', 'none');
  await expect(field(page, 'Fast length')).toHaveValue('12');
  await expect(field(page, 'Slow length')).toHaveValue('26');
  await expect(field(page, 'MACD color')).toHaveText('#3b82f6');
  await expect(field(page, 'Fast length')).toHaveAttribute('aria-invalid', 'false');
  expect(await names(page)).toEqual(['MACD 12 26 9']);
  expect(await saved(page)).toEqual(['macd 12']);
  // There is nothing to bring back any more, but a text that is no number goes.
  await field(page, 'Fast length').fill('');
  await button(page, 'Reset').click();
  await expect(field(page, 'Fast length')).toHaveValue('12');
  expect(await saved(page)).toEqual(['macd 12']);
  // A screen reader can press it without taking the focus from the field.
  await field(page, 'Fast length').fill('x');
  await button(page, 'Reset').evaluate((each: HTMLElement) => each.click());
  await expect(field(page, 'Fast length')).toHaveValue('12');
  // Nobody types here any more, so a change from outside is shown, also in the field with the focus.
  await field(page, 'Fast length').focus();
  await page.evaluate(() => window.api.change(window.api.active[0]!, { inputs: { fast: 8 } }));
  await expect(field(page, 'Fast length')).toHaveValue('8');
});

test('keys in the form are those of the form: the chart stays, and Escape closes the form and not the crosshair', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  // A tap leaves a crosshair, and the mouse goes away from the chart without taking it.
  await page.evaluate(() => {
    const { controls } = window.chart.chart as unknown as { controls: { setCrosshair(point: object): void } };
    controls.setCrosshair({ x: 200, y: 200 });
    const seen = Object.assign(window, { escapes: 0, last: undefined as KeyboardEvent | undefined });
    addEventListener('keydown', (event) => (seen.last = event), true);
    addEventListener('keydown', ({ key }) => (seen.escapes += Number(key === 'Escape')));
  });
  await openForm(page, 'SMA 20');
  const before = await shown(page);
  expect(before.crosshair).not.toBeNull();
  for (const key of ['End', 'ArrowLeft', 'ArrowRight', '+', '-', '=', 'Home', 'ArrowUp', 'Enter']) {
    await page.keyboard.press(key);
  }
  // Where the cursor was is up to the browser.
  await expect(field(page, 'Length')).toHaveValue(/[+][-]=/);
  await expect(field(page, 'Length')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  expect(await shown(page)).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as { escapes: number }).escapes)).toBe(0);
  // A native dialog around the chart does not hear of the key, but closes unless it is prevented.
  expect(await page.evaluate(() => (window as unknown as { last: KeyboardEvent }).last.defaultPrevented)).toBe(true);
});

test('focus: into the form, back to the button that opened it, and to the chart when the indicator is removed', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'sma' }]);
  await openForm(page, 'SMA 20', 'last');
  await expect(field(page, 'Length')).toBeFocused();
  // What stands there is selected, so that a new length can be typed at once.
  await page.keyboard.type('50');
  await expect(field(page, 'Length')).toHaveValue('50');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Settings of SMA 50')).toBeFocused();

  // The same name again: the settings of the second one, not of the first.
  await openForm(page, 'SMA 50');
  await field(page, 'Length').fill('20');
  await button(page, 'Close').click();
  await expect(button(page, 'Settings of SMA 20').last()).toBeFocused();

  await openForm(page, 'SMA 20', 'last');
  await page.evaluate(() => window.api.remove(window.api.active[1]!));
  await expect(form(page)).toHaveCount(0);
  await expect(chartRoot(page)).toBeFocused();
  expect(await names(page)).toEqual(['SMA 20', 'SMA 20 removed']);

  await openList(page);
  await button(page, 'Remove SMA 20').focus();
  await page.keyboard.press('Enter');
  await expect(chartRoot(page)).toBeFocused();
  expect(await names(page)).toEqual(['SMA 20 removed']);
});

test('settings of another indicator take the place of the open ones, and pressing the same button again keeps the text', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'rsi' }]);
  await openForm(page, 'SMA 20');
  await field(page, 'Length').fill('501');
  await openForm(page, 'SMA 20');
  await expect(field(page, 'Length')).toHaveValue('501');
  await expect(field(page, 'Length')).toBeFocused();
  await openForm(page, 'RSI 14');
  await expect(form(page)).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'RSI', exact: true })).toBeVisible();
  await expect(field(page, 'Length')).toBeFocused();
  // A press that does not give the button the focus, as in Safari: the form that closes leaves it to the new one.
  await openList(page);
  await button(page, 'Settings of SMA 20').evaluate((each: HTMLElement) => each.click());
  await nextFrame(page);
  await expect(page.getByRole('dialog', { name: 'SMA', exact: true })).toBeVisible();
  await expect(field(page, 'Length')).toBeFocused();
  expect(await names(page)).toEqual(['SMA 20', 'RSI 14']);
});

test('the settings of an indicator that is removed meanwhile close, those of another one stay. The focus is left where it is', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }, { id: 'ema' }, { id: 'rsi' }], { width: 200 });
  await openForm(page, 'SMA 20');
  await openList(page);
  await button(page, 'Remove EMA 20').focus();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(form(page)).toHaveCount(2);
  await expect(moreList(page)).toBeFocused();
  await menuButton(page).focus();
  await page.evaluate(() => window.api.remove(window.api.active[0]!));
  await expect(form(page)).toHaveCount(0);
  await nextFrame(page);
  await expect(menuButton(page)).toBeFocused();
});

test('ticks, a new bar, a reload, another symbol and another theme take nothing away from somebody who types', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await openForm(page, 'SMA 20');
  await field(page, 'Length').fill('1234');
  await field(page, 'Length').evaluate((each) => (each as HTMLInputElement).setSelectionRange(1, 2));
  const untouched = async () => {
    await nextFrame(page);
    expect(
      await field(page, 'Length').evaluate((each) => {
        const { value, selectionStart, selectionEnd } = each as HTMLInputElement;
        return [value, selectionStart, selectionEnd, document.activeElement === each];
      }),
    ).toEqual(['1234', 1, 2, true]);
  };
  for (const time of [Date.UTC(2026, 3, 30), Date.UTC(2026, 4, 1)]) {
    await page.evaluate((time) => window.chart.feed.emit({ time, open: 90, high: 90, low: 90, close: 90 }), time);
    await untouched();
  }
  await setLook(page, { light: true });
  await untouched();
  await page.evaluate(() => {
    const { feed, chart } = window.chart;
    feed.pages = [window.harness.generateBars(60, { step: 86_400_000 })];
    chart.reload();
  });
  await untouched();
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.info = { ...feed.info, id: 'MSFT', name: 'MSFT' };
    feed.pages = [window.harness.generateBars(60, { step: 86_400_000 })];
    chart.update({ symbol: 'MSFT' });
  });
  await untouched();
  await expect(page.locator('[data-part=legend]')).toContainText(/MSFT.*Close\s\d/);
  await untouched();
  // And the form still works.
  await field(page, 'Length').fill('7');
  expect(await names(page)).toEqual(['SMA 7']);
  expect(await errors(page)).toEqual([]);
});

test('an indicator that throws can be changed and removed from its row, also without the other rows', async ({
  page,
}) => {
  await mountIndicators(page, [], { options: { legend: false } });
  await page.evaluate(() => {
    const { defineIndicator, sma } = window.harness;
    const picky = defineIndicator({
      ...sma,
      calculate: (bars, inputs, about) => {
        if (inputs.length === 20) {
          throw new Error('boom');
        }
        return sma.calculate(bars, inputs, about);
      },
    });
    window.api.update({ available: [picky, window.harness.rsi] });
    window.api.add({ id: 'sma' });
    window.api.add({ id: 'rsi' });
  });
  expect(await names(page)).toEqual(['SMA: error']);
  await openForm(page, 'SMA 20');
  await field(page, 'Length').fill('5');
  expect(await names(page)).toEqual([]);
  // Its button is gone, so the chart gets the focus.
  await page.keyboard.press('Escape');
  await expect(chartRoot(page)).toBeFocused();
  await page.evaluate(() => window.api.change(window.api.active[0]!, { inputs: { length: 20 } }));
  await nextFrame(page);
  await button(page, 'Remove SMA 20').focus();
  await page.keyboard.press('Enter');
  expect(await names(page)).toEqual(['SMA 20 removed']);
  expect(await page.evaluate(() => window.api.active.map(({ id }) => id))).toEqual(['rsi']);
});

test('a rule that throws: the form says so, the page hears of it once in a row, and nothing changes', async ({
  page,
}) => {
  await mountIndicators(page);
  await page.evaluate(() => {
    const { defineIndicator, sma } = window.harness;
    const validate = ({ length }: { length: number }) => {
      if (length > 100) {
        throw new Error('boom');
      }
      return null;
    };
    window.api.update({ available: [defineIndicator({ ...sma, validate })] });
    window.api.add({ id: 'sma' });
  });
  await nextFrame(page);
  await openForm(page, 'SMA 20');
  for (const typed of ['101', '102', '30', '103']) {
    await field(page, 'Length').fill(typed);
  }
  await expect(field(page, 'Length')).toHaveAccessibleDescription('SMA: error');
  expect(await names(page)).toEqual(['SMA 20']);
  expect(await errors(page)).toEqual(Array(2).fill('module-error Module "indicators": boom'));
});

test('an indicator without inputs has no settings to open', async ({ page }) => {
  await mountIndicators(page);
  await page.evaluate(() => {
    const { defineIndicator } = window.harness;
    const calculate = (bars: readonly object[]) => ({ value: bars.map(() => 1) });
    window.api.update({
      available: [
        defineIndicator({
          id: 'one',
          name: 'One',
          inputs: {},
          warmup: () => 0,
          pane: 'own',
          plots: { value: { type: 'columns' } },
          calculate,
        }),
      ],
    });
    window.api.add({ id: 'one' });
  });
  expect(await names(page)).toEqual(['One']);
  await expect(button(page, 'Remove One')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
});

test('a chart of 320 px, in Polish: the form stays inside and scrolls, also when the chart gets narrower or lower', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await mountIndicators(page, [{ id: 'macd' }], { width: 320, height: 480, polish: true });
  await page.evaluate(() => (document.body.style.margin = '0'));
  await button(page, 'Ustawienia MACD 12 26 9').focus();
  await page.keyboard.press('Enter');
  await field(page, 'Długość szybkiej średniej').fill('30');
  for (const [width, height] of [
    [320, 480],
    [240, 480],
    [320, 240],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((size) => Object.assign(window.chart.box.style, size), {
      width: `${width}px`,
      height: `${height}px`,
    });
    await nextFrame(page);
    expect(await isInside(page, 'dialog')).toBe(true);
    // Nothing sticks out to the side, and everything can be reached.
    expect(await form(page).evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
    for (const name of ['Przywróć domyślne', 'Zamknij']) {
      await button(page, name).focus();
      // Firefox does not scroll for a single pixel that is missing.
      await expect(button(page, name)).toBeInViewport({ ratio: 0.95 });
    }
  }
  // The list opens over the form. This looks for what is really under the pointer.
  await menuButton(page).click();
  await item(page, 'EMA').hover();
  await page.keyboard.press('Escape');
  // Too low for the row with the fonts of any machine.
  await page.evaluate(() => (window.chart.box.style.height = '180px'));
  await nextFrame(page);
  await button(page, 'Zamknij').click();
  await expect(form(page)).toHaveCount(0);
  // The row of MACD does not fit any more, and its button is hidden with it.
  await expect(chartRoot(page)).toBeFocused();
});

test('another layout has another indicator under the same key: the form closes, and the chart goes on', async ({
  page,
}) => {
  await mountIndicators(page, []);
  await page.evaluate(() => window.chart.chart.open({ layout: { indicators: { active: [{ id: 'sma', key: 'a' }] } } }));
  await openForm(page, 'SMA 20');
  await page.evaluate(() =>
    window.chart.chart.open({ layout: { indicators: { active: [{ id: 'macd', key: 'a' }] } } }),
  );
  await expect(form(page)).toBeHidden();
  await expect(chartRoot(page)).toBeFocused();
  expect(await names(page)).toEqual(['MACD 12 26 9']);
});

test('the page fixes the list: the menu and the buttons go, and come back', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await expect(menuButton(page)).toBeVisible();
  await page.evaluate(() => window.chart.chart.update({ fixed: ['indicators.active'] as never }));
  await expect(menuButton(page)).toBeHidden();
  await expect(button(page, 'Remove SMA 20')).toHaveCount(0);
  await page.evaluate(() => window.chart.chart.update({ fixed: [] }));
  await expect(menuButton(page)).toBeVisible();
});
