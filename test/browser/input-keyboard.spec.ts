import { expect, test, type Page } from '@playwright/test';
import { confirmLive, control, mount, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { at, indexAt, move, PLOT, ready, shown } from './input-setup.ts';

const root = (page: Page) => page.locator('[role=group]');
const ring = (page: Page) => page.locator('[data-part=focus-ring]');

/** A chart between two buttons, focused with Tab. */
async function focused(page: Page, theme?: 'dark' | 'light'): Promise<void> {
  if (theme) {
    // A real theme, so without the pure candle colors the other tests wait for.
    await mount(page, { theme });
    await expect(page.locator('[data-part=legend]')).toContainText('C');
  } else await ready(page);
  await page.evaluate(() => {
    for (const [place, name] of [
      ['prepend', 'before'],
      ['append', 'after'],
    ] as const) {
      const button = document.createElement('button');
      button.textContent = button.id = name;
      document.body[place](button);
    }
  });
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(root(page)).toBeFocused();
}

test('keyboard pans, zooms, jumps to the latest bar and leaves with Tab', async ({ page }) => {
  await focused(page);
  const step = PLOT.width / 10 / 8;
  await page.keyboard.press('ArrowLeft');
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - step, 6);
  await page.keyboard.press('ArrowRight');
  expect((await shown(page)).rightOffset).toBeCloseTo(5, 6);
  for (const [key, width] of [
    ['+', 9.6],
    ['=', 11.52],
    ['-', 9.6],
  ] as const) {
    await page.keyboard.press(key);
    expect((await shown(page)).barWidth).toBeCloseTo(width, 6);
  }
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('End');
  expect((await shown(page)).rightOffset).toBe(5);
  await page.keyboard.press('Tab');
  await expect(root(page)).not.toBeFocused();
});

test('only its own keys are prevented, and none with ctrl, meta or alt', async ({ page }) => {
  await focused(page);
  const prevented = (init: KeyboardEventInit) =>
    root(page).evaluate((root, init) => {
      const event = new KeyboardEvent('keydown', { ...(init as KeyboardEventInit), bubbles: true, cancelable: true });
      root.dispatchEvent(event);
      return event.defaultPrevented;
    }, init as object);
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey'] as const) {
    for (const key of ['+', '-', 'ArrowLeft', 'End']) expect(await prevented({ key, [modifier]: true })).toBe(false);
  }
  for (const key of ['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'a']) expect(await prevented({ key })).toBe(false);
  const view = await shown(page);
  expect([view.barWidth, view.rightOffset]).toEqual([8, 5]);
  expect(await prevented({ key: 'ArrowLeft' })).toBe(true);
});

test('Shift and an arrow go from bar to bar: the legend has its values, the crosshair its time, and Escape ends it', async ({
  page,
}) => {
  await recordTexts(page);
  await focused(page);
  const bars = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }));
  const shows = async (index: number) => {
    const { open, high, low, close, time } = bars[index]!;
    for (const [i, value] of [open, high, low, close].entries()) {
      await expect(page.locator('[data-part=legend]')).toContainText(
        `${['Open', 'High', 'Low', 'Close'][i]}\u00a0${value.toFixed(2)}`,
      );
    }
    const day = new Date(time).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    expect(
      await page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text)),
    ).toContain(day);
  };
  for (const [key, index] of [
    ['Left', 119],
    ['Left', 118],
    ['Left', 117],
    ['Right', 118],
  ] as const) {
    await page.evaluate(() => ((window as unknown as { texts: unknown[] }).texts.length = 0));
    await page.keyboard.press(`Shift+Arrow${key}`);
    await nextFrame(page);
    await shows(index);
  }
  expect((await shown(page)).rightOffset).toBe(5);
  await page.keyboard.press('Escape');
  expect((await shown(page)).crosshair).toBeNull();
  await expect(page.locator('[data-part=legend]')).toContainText(`Close ${bars[119]!.close.toFixed(2)}`);
});

test('with crosshair: false Shift and an arrow do nothing', async ({ page }) => {
  await focused(page);
  await page.evaluate(() => window.chart.chart.update({ crosshair: false }));
  await page.keyboard.press('Shift+ArrowLeft');
  const { crosshair, rightOffset } = await shown(page);
  expect([crosshair, rightOffset]).toEqual([null, 5]);
});

test('0 fits the prices again after the axis was scaled by hand', async ({ page }) => {
  await focused(page);
  const { range } = await shown(page);
  await control(page, 'scalePrice', 2);
  expect((await shown(page)).manual).not.toBeNull();
  await page.keyboard.press('0');
  const after = await shown(page);
  expect([after.manual, after.range]).toEqual([null, range]);
});

test('Escape hides the crosshair', async ({ page }) => {
  await focused(page);
  await move(page, 300, 200);
  expect((await shown(page)).crosshair).not.toBeNull();
  await page.keyboard.press('Escape');
  expect((await shown(page)).crosshair).toBeNull();
});

for (const theme of ['dark', 'light'] as const) {
  test(`keyboard focus shows an outline inside the chart, ${theme}`, async ({ page }) => {
    await focused(page, theme);
    await expect(ring(page)).toBeVisible();
    const [outline, chart] = [(await ring(page).boundingBox())!, (await root(page).boundingBox())!];
    expect(outline).toEqual(chart);
    const [color, text, width] = await ring(page).evaluate((ring) => {
      const style = getComputedStyle(ring);
      return [style.borderTopColor, getComputedStyle(ring.parentElement!).color, style.borderTopWidth];
    });
    expect([color, width]).toEqual([text, '2px']);
    await page.keyboard.press('Tab');
    await expect(ring(page)).toBeHidden();
  });
}

test('a mouse press focuses without an outline and without scrolling', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    document.body.style.height = '3000px';
    scrollTo(0, 100);
  });
  await page.mouse.click(...(await at(page, 300, 200)));
  await expect(root(page)).toBeFocused();
  await expect(ring(page)).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(100);
});

test('a press after keyboard focus elsewhere shows no outline, and a right press does not hide the next one', async ({
  page,
}) => {
  await focused(page);
  await page.keyboard.press('Shift+Tab');
  await page.mouse.click(...(await at(page, 300, 200)));
  await expect(root(page)).toBeFocused();
  await expect(ring(page)).toBeHidden();

  // A right press may get no release.
  await root(page).evaluate((root) =>
    root.dispatchEvent(new PointerEvent('pointerdown', { button: 2, bubbles: true })),
  );
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(ring(page)).toBeVisible();
});

test('a mouse click on Retry shows no outline', async ({ page }) => {
  await open(page);
  await page.evaluate(() => void (window.chart = window.harness.mount({ unknownSymbol: true })));
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await page.evaluate(() => (window.chart.feed.resolveSymbol = () => new Promise(() => {})));
  await retry.click();
  await expect(root(page)).toBeFocused();
  await expect(ring(page)).toBeHidden();
});

test('activating Retry keeps the place for a keyboard user', async ({ page }) => {
  await open(page);
  await page.evaluate(() => void (window.chart = window.harness.mount({ unknownSymbol: true })));
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  // Never settles, so the button does not come back.
  await page.evaluate(() => (window.chart.feed.resolveSymbol = () => new Promise(() => {})));
  await retry.focus();
  await retry.press('Enter');
  await expect(retry).toBeHidden();
  await expect(root(page)).toBeFocused();
  await expect(ring(page)).toBeVisible();
});

test('keys zoom around the last bar, or around the middle once it is out of sight', async ({ page }) => {
  await focused(page);
  const lastX = (view: { barWidth: number; rightOffset: number }) =>
    PLOT.width - (view.rightOffset + 0.5) * view.barWidth;
  const before = lastX(await shown(page));
  await page.keyboard.press('+');
  expect(lastX(await shown(page))).toBeCloseTo(before, 6);

  await page.keyboard.press('End');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  const away = await shown(page);
  expect(lastX(away)).toBeGreaterThan(PLOT.width);
  await page.keyboard.press('-');
  const after = await shown(page);
  expect(indexAt(after, PLOT.width / 2)).toBeCloseTo(indexAt(away, PLOT.width / 2), 6);
});

test("keys on the chart's own parts are left alone", async ({ page }) => {
  await focused(page);
  const prevented = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    window.chart.canvas('overlay').dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  expect((await shown(page)).rightOffset).toBe(5);
});

test('a press on Retry released outside the chart does not hide the next outline', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.chart = window.harness.mount({ unknownSymbol: true });
    const button = document.createElement('button');
    button.textContent = button.id = 'before';
    document.body.prepend(button);
  });
  const box = (await page.getByRole('button', { name: 'Retry' }).boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + 3);
  await page.mouse.down();
  await page.mouse.move(900, 700, { steps: 3 });
  await page.mouse.up();
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(root(page)).toBeFocused();
  await expect(ring(page)).toBeVisible();
});

test('a chart without a focus ring keeps the outline of the browser', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  await page.evaluate(() => void (window.chart = window.harness.mount()));
  await expect(root(page)).toBeVisible();
  expect(await root(page).evaluate((root) => root.style.outline)).toBe('');
});

test('a focused chart does not announce every price, says of what time its own is, and catches up on blur', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, { time: '10:00:07' });
    Date.now = () => Date.parse(`2027-01-04T${(window as unknown as { time: string }).time}`);
  });
  await ready(page);
  await confirmLive(page);
  const emit = (close: number) =>
    page.evaluate((close) => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
    }, close);
  await emit(101);
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D, 101.00');
  await root(page).focus();
  await page.evaluate(() => Object.assign(window, { time: '10:30:00' }));
  for (const close of [102, 103]) {
    await emit(close);
    await expect(page.locator('[data-part=legend]')).toContainText(`Close ${close}.00`);
    await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, 101\.00 at 10:00:07\sAM$/);
  }
  await root(page).blur();
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D, 103.00');

  // What is more than a new price comes at once. A price that is not live gets no time: it would look like a new one.
  await root(page).focus();
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, 103\.00 at 10:30:00\sAM$/);
  await emit(104);
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D, 104.00, Not live');
  await page.evaluate(() => {
    window.chart.feed.info = { ...window.chart.feed.info, name: 'MSFT' };
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000, seed: 7 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(root(page)).toHaveAttribute('aria-label', /^MSFT, 1D, /);
});

test('the name is current after a window switch, which blurs a chart that stays active', async ({ page }) => {
  await ready(page);
  await confirmLive(page);
  const emit = (close: number) =>
    page.evaluate((close) => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) });
    }, close);
  const dispatch = (type: string) =>
    root(page).evaluate((root, type) => void root.dispatchEvent(new FocusEvent(type)), type);
  const name = (close: number) => expect(root(page)).toHaveAttribute('aria-label', `AAPL, 1D, ${close}.00`);
  const held = (close: number) =>
    expect(root(page)).toHaveAttribute('aria-label', new RegExp(`^AAPL, 1D, ${close}\\.00 at `));

  await emit(101);
  await name(101);
  await root(page).focus();
  await emit(102);
  await expect(page.locator('[data-part=legend]')).toContainText('Close 102.00');
  await dispatch('blur');
  await expect(root(page)).toBeFocused();
  await name(102);
  await emit(103);
  await name(103);
  await dispatch('focus');
  await held(103);
  // Focused again: prices wait again.
  await emit(104);
  await expect(page.locator('[data-part=legend]')).toContainText('Close 104.00');
  await held(103);
});

test('accessible name', async ({ page }) => {
  await ready(page);
  await confirmLive(page);
  const last = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
  const name = `AAPL, 1D, ${last.close.toFixed(2)}`;
  await expect(root(page)).toHaveAttribute('aria-label', name);
  await expect(root(page)).toHaveAttribute('aria-roledescription', 'chart');
  await expect(root(page)).toHaveAttribute('tabindex', '0');

  const writes = await root(page).evaluate(async (root) => {
    let writes = 0;
    const observer = new MutationObserver((records) => (writes += records.length));
    observer.observe(root, { attributeFilter: ['aria-label'] });
    // The same last price again, and a pan.
    window.chart.feed.emit({ ...window.harness.generateBars(120, { step: 86_400_000 }).at(-1)! });
    (window.chart.chart as unknown as { controls: { panBy(dx: number, dy: number): void } }).controls.panBy(50, 0);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    observer.disconnect();
    return writes;
  });
  expect(writes).toBe(0);

  await page.evaluate(() => window.chart.feed.disconnect());
  await nextFrame(page);
  await expect(root(page)).toHaveAttribute('aria-label', `${name}, Not live`);

  await page.evaluate(() => {
    window.chart.feed.info = { ...window.chart.feed.info, name: 'MSFT' };
    window.chart.feed.pages = [new Promise(() => {})];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  // No price of another symbol.
  await expect(root(page)).toHaveAttribute('aria-label', 'MSFT, 1D');
});
