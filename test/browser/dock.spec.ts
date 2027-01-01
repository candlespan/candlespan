// The buttons at the end of the row above the chart, and in the dock below a narrow one.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open, openList } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Setup {
  width: number;
  height?: number;
  polish?: boolean;
  search?: boolean;
}

async function mount(page: Page, { search = true, polish, ...size }: Setup): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ size, search, polish }) => {
      const { harness } = window;
      const { sma, ema, rsi, chartTypes, scales } = harness;
      window.chart = harness.mount({
        ...size,
        bare: true,
        bars: 300,
        chart: {
          timezone: 'Etc/UTC',
          modules: [
            harness.language(polish ? harness.pl : { locale: 'en-US' }),
            harness.indicators({ available: [sma, ema, rsi], initial: [{ id: 'sma' }] }),
            chartTypes.chartType({ available: [chartTypes.candles, chartTypes.line] }),
            scales.priceScale(),
            ...(search ? [harness.symbolSearch({ search: async () => [] })] : []),
          ],
        },
      });
    },
    { size, search, polish },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

/** What is in the row, the dock and at the side follows the width in the next frame. */
async function resize(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
  await nextFrame(page);
  await nextFrame(page);
}

const row = (page: Page) => page.locator('[data-part=top-row]');
const dock = (page: Page) => page.locator('[data-part=dock]');
const root = (page: Page) => page.locator('[role=group]').first();
const types = (page: Page) => page.getByRole('button', { name: /^(Chart type|Typ wykresu)/ });
const scale = (page: Page) => page.getByRole('button', { name: /^(Price scale|Skala cen)/ });
const place = async (part: ReturnType<typeof row>) => {
  const { x, y, width, height } = (await part.boundingBox())!;
  return { left: x, top: y, right: x + width, bottom: y + height, height };
};

/** Whether all of it can be seen and pressed: nothing cuts it off, and nothing lies on it. */
const isOnTop = (part: ReturnType<typeof row>) =>
  part.evaluate((part) => {
    const { left, top, right, bottom } = part.getBoundingClientRect();
    return [
      [left + 12, top + 12],
      [right - 12, top + 12],
      [left + 12, bottom - 12],
      [right - 12, bottom - 12],
    ].every(([x, y]) => part.contains(document.elementFromPoint(x!, y!)));
  });

test('640 px: the buttons are at the right end of the row. 639 px: they are in the dock', async ({ page }) => {
  await mount(page, { width: 640, height: 500 });
  const inRow = async () => {
    await expect(dock(page)).toHaveCount(0);
    const [whole, search, last] = [
      await place(row(page)),
      await place(page.getByRole('combobox')),
      await place(scale(page)),
    ];
    expect(whole.height).toBe(56);
    expect(search.left).toBeLessThan(whole.left + 20);
    expect(last.right).toBe(whole.right - 14);
    expect((await place(types(page))).height).toBe(36);
  };
  const inDock = async () => {
    await expect(row(page).getByRole('button', { name: /Indicators|Chart type|Price scale/ })).toHaveCount(0);
    const [above, chart, below] = [await place(row(page)), await place(root(page)), await place(dock(page))];
    expect([below.height, below.top, chart.top]).toEqual([66, chart.bottom, above.bottom]);
    expect(below.bottom - above.top).toBe(500);
    for (const button of await dock(page).getByRole('button').all()) {
      expect((await place(button)).height).toBe(44);
    }
  };
  await inRow();
  await resize(page, 639);
  await inDock();
  await resize(page, 640);
  await inRow();
  await mount(page, { width: 639, height: 500 });
  await inDock();
  expect(await errors(page)).toEqual([]);
});

test('without anything to read there is no row above a dock', async ({ page }) => {
  await mount(page, { width: 390, height: 500, search: false });
  await expect(row(page)).toHaveCount(0);
  await expect(dock(page)).toHaveCount(1);
  await resize(page, 800);
  await expect(row(page)).toHaveCount(1);
  await expect(dock(page)).toHaveCount(0);
});

for (const polish of [false, true]) {
  test(`320 px${polish ? ', in Polish' : ''}: every list opens upwards from its button and ends inside the chart`, async ({
    page,
  }) => {
    await mount(page, { width: 320, height: 420, polish });
    const chart = await place(root(page));
    const { top } = await place(dock(page));
    for (const button of await dock(page).locator('[aria-haspopup=menu]').all()) {
      await button.click();
      const list = page.getByRole('menu');
      const { left, right, top: start, bottom } = await place(list);
      expect(start).toBeGreaterThanOrEqual(chart.top);
      expect(left).toBeGreaterThanOrEqual(chart.left + 8);
      expect(right).toBeLessThanOrEqual(chart.right - 8);
      expect(Math.abs(bottom - top)).toBeLessThanOrEqual(2);
      const own = await place(button);
      expect(own.left < right && own.right > left).toBe(true);
      expect(await isOnTop(list)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(list).toHaveCount(0);
      await expect(button).toBeFocused();
    }
    expect(await errors(page)).toEqual([]);
  });
}

test('a dock that is too narrow for its buttons can be pushed sideways, and the list stays at its button', async ({
  page,
}) => {
  await mount(page, { width: 150, height: 420 });
  const end = dock(page).locator('> div');
  expect(await end.evaluate((end) => end.scrollWidth > end.clientWidth)).toBe(true);
  await end.evaluate((end) => (end.scrollLeft = end.scrollWidth));
  const [button, whole] = [await place(scale(page)), await place(dock(page))];
  // It is in a capsule.
  expect(button.right).toBeCloseTo(whole.right - 14, 0);
  await scale(page).click();
  const list = page.getByRole('menu');
  expect(await isOnTop(list)).toBe(true);
  expect((await place(list)).right).toBeCloseTo(whole.right - 8, 0);
});

test('the settings of an indicator open upwards too, and can be used', async ({ page }) => {
  await mount(page, { width: 390, height: 500 });
  await openList(page);
  await page.getByRole('button', { name: 'Settings of SMA 20' }).focus();
  await page.keyboard.press('Enter');
  const form = page.getByRole('dialog');
  const [own, chart] = [await place(form), await place(root(page))];
  expect(own.top).toBeGreaterThanOrEqual(chart.top);
  expect(Math.abs(own.bottom - (await place(dock(page))).top)).toBeLessThanOrEqual(2);
  expect(await isOnTop(form)).toBe(true);
  // A phone that is turned: the form goes to the row, with its focus and with what was typed.
  const field = form.locator('input').first();
  await field.fill('3');
  await resize(page, 800);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('3');
  expect((await place(form)).top).toBeCloseTo((await place(row(page))).bottom - 2, 0);
  await resize(page, 390);
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});

test('what opens beside the chart stands above the dock, which stays where it is', async ({ page }) => {
  await mount(page, { width: 390, height: 500 });
  const before = await place(types(page));
  await page.evaluate(() => {
    const { harness, chart } = window;
    const element = Object.assign(document.createElement('div'), { id: 'ticket' });
    Object.assign(element.style, { height: '120px' });
    const ticket = {
      name: 'ticket',
      attach: ({ addElement }: { addElement(place: 'side', element: HTMLElement): void }) =>
        addElement('side', element),
    };
    const { sma, chartTypes, scales } = harness;
    chart.chart.update({
      modules: [
        harness.indicators({ available: [sma] }),
        chartTypes.chartType({ available: [chartTypes.candles, chartTypes.line] }),
        scales.priceScale(),
        ticket,
      ],
    });
  });
  await nextFrame(page);
  const [chart, side, below] = [
    await place(root(page)),
    await place(page.locator('[data-part=side]')),
    await place(dock(page)),
  ];
  expect([side.top, side.bottom]).toEqual([chart.bottom, below.top]);
  expect((await place(types(page))).top).toBe(before.top);
  // Tab goes down the page.
  expect(
    await page.evaluate(() => {
      const [a, b, c] = ['[role=group]', '[data-part=side]', '[data-part=dock]'].map((part) =>
        window.chart.box.querySelector(part)!,
      );
      return [a!.compareDocumentPosition(b!), b!.compareDocumentPosition(c!)];
    }),
  ).toEqual([4, 4]);
});

test('hidden, the buttons stay where they are, and shown again they are where they belong', async ({ page }) => {
  await mount(page, { width: 800, height: 500 });
  const display = (value: string, width: number) =>
    page.evaluate(([value, width]) => Object.assign(window.chart.box.style, { display: value, width: `${width}px` }), [
      value,
      width,
    ] as const);
  await display('none', 800);
  await nextFrame(page);
  await expect(dock(page)).toHaveCount(0);
  await display('', 390);
  await nextFrame(page);
  await nextFrame(page);
  await expect(dock(page).getByRole('button')).toHaveCount(3);
});

test('without its modules the dock is gone, and the chart takes its focus and its place', async ({ page }) => {
  await mount(page, { width: 390, height: 500 });
  await types(page).focus();
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(root(page)).toBeFocused();
  await expect(dock(page)).toHaveCount(0);
  expect((await place(root(page))).height).toBe(500);
  expect(await errors(page)).toEqual([]);
});
