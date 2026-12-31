// The templates that a broker copies: in plain TypeScript under a strict CSP, and in React.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { test as reactTest } from './react-setup.ts';

const SIZES = { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 700 } };

const plot = (page: Page) => page.locator('[aria-roledescription=chart]');
const interval = (page: Page) => page.getByRole('button', { name: /^Interval, / });
const favorites = (page: Page) => page.getByRole('group', { name: 'Favorites' }).getByRole('button');
const type = (page: Page) => page.getByRole('button', { name: /^Chart type/ });
const boxOf = async (part: ReturnType<typeof plot>) => (await part.boundingBox())!;

async function openPlain(page: Page): Promise<void> {
  await page.goto('/test/browser/templates.html');
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

/** What a trader does with it, in each template and size. */
async function use(page: Page, isPhone: boolean): Promise<void> {
  await expect(interval(page)).toHaveAccessibleName('Interval, 1 hour');
  if (isPhone) {
    await expect(favorites(page)).toHaveCount(0);
    await interval(page).click();
    await page.getByRole('menuitemradio', { name: '4h' }).click();
  } else {
    await favorites(page).filter({ hasText: '4h' }).click();
    await expect(favorites(page).and(page.getByRole('button', { pressed: true }))).toHaveText('4h');
  }
  await expect(interval(page)).toHaveAccessibleName('Interval, 4 hours');
  await expect(plot(page)).toHaveAttribute('aria-label', /, 4h,/);

  await type(page).click();
  const list = page.getByRole('menu', { name: 'Chart type' });
  const [at, opener] = [await boxOf(list), await boxOf(type(page))];
  if (isPhone) {
    expect(at.y + at.height).toBeLessThan(opener.y);
  } else {
    expect(at.y).toBeGreaterThan(opener.y + opener.height - 1);
  }
  await list.getByRole('menuitemradio', { name: 'Line' }).click();
  await expect(type(page)).toHaveAccessibleName('Chart type: Line');

  const field = page.getByRole('combobox');
  await field.click();
  await field.fill('ms');
  await page.getByRole('option').first().click();
  await expect(field).toHaveValue('MSFT');
  await expect(plot(page)).toHaveAttribute('aria-label', /MSFT/);
}

/** The bar and the dock are whole, and the chart has the rest. */
async function expectFits(
  page: Page,
  { width, height }: { width: number; height: number },
  isPhone: boolean,
): Promise<void> {
  expect(
    await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]),
  ).toEqual([width, height]);
  const [chart, first] = [await boxOf(plot(page)), await boxOf(interval(page))];
  expect([chart.x, chart.width]).toEqual([0, width]);
  expect(chart.height).toBeGreaterThan(height - 140);
  if (isPhone) {
    expect(first.y).toBeGreaterThan(chart.y + chart.height);
  } else {
    expect(first.y + first.height).toBeLessThan(chart.y);
  }
}

for (const [name, viewport] of Object.entries(SIZES)) {
  const isPhone = name === 'phone';
  test.describe(name, () => {
    test.use({ viewport });

    test('ledger: a trader can use it, and it needs nothing inline', async ({ page }) => {
      const logged: string[] = [];
      page.on('pageerror', ({ message }) => logged.push(message));
      // Firefox logs that the CSP stops the icon of the tab, which the browser itself asks for.
      page.on(
        'console',
        (message) =>
          message.type() === 'error' && !message.text().includes('/favicon.ico') && logged.push(message.text()),
      );
      await openPlain(page);
      await expectFits(page, viewport, isPhone);
      await use(page, isPhone);
      expect(await page.evaluate(() => window.violations)).toEqual([]);
      expect(logged).toEqual([]);
      await page.evaluate(() => window.ledger.destroy());
      await expect(page.getByRole('combobox')).toHaveCount(0);
      await expect(plot(page)).toHaveCount(0);
    });

    reactTest('ledger-react: the same, and one chart for all of it', async ({ page }) => {
      await page.goto('/test/browser/react.html');
      await page.waitForFunction(() => window.react);
      await page.evaluate(() => {
        const { react, harness } = window;
        document.body.style.margin = '0';
        const props = {
          datafeed: harness.manySymbols(),
          symbol: 'AAPL',
          search: async () => [{ symbol: 'MSFT', name: 'Microsoft' }],
          since: async () => ({ price: 100, day: '2026-01-02' }),
        };
        const seen = { charts: 0 };
        const page = react.createElement(
          'div',
          { style: { height: '100vh' } },
          react.createElement(react.Ledger, props),
        );
        Object.assign(window, { seenCharts: seen, page: react.mountTree(page, seen) });
      });
      await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
      await nextFrame(page);
      await expectFits(page, viewport, isPhone);
      await use(page, isPhone);
      const left = await page.evaluate(() => {
        const { seenCharts, page } = window as unknown as {
          seenCharts: { charts: number };
          page: { box: HTMLElement; unmount(): void };
        };
        page.unmount();
        return [seenCharts.charts, page.box.innerHTML];
      });
      expect(left).toEqual([1, '']);
    });
  });
}

test('the rail of the README: lists open beside it, over the plot', async ({ page }) => {
  await page.setViewportSize(SIZES.desktop);
  const css = /```css\n(.*?)```/s.exec(readFileSync('templates/ledger/README.md', 'utf8'))![1]!;
  await page.route('**/templates/ledger/ledger.css', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `${await response.text()}\n${css}` });
  });
  await openPlain(page);
  const chart = await boxOf(plot(page));
  expect([chart.x, chart.width]).toEqual([56, 1224]);
  await expect(type(page)).toHaveText('');
  for (const button of await page.locator('.ledger-tools').getByRole('button').all()) {
    const { x, width } = await boxOf(button);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(56);
  }
  await type(page).click();
  const list = await boxOf(page.getByRole('menu', { name: 'Chart type' }));
  expect([list.x, list.y, list.width]).toEqual([60, chart.y, 190]);
});

test('a phone that is turned to its side and back: the favorites come and go', async ({ page }) => {
  await page.setViewportSize(SIZES.phone);
  await openPlain(page);
  await expect(favorites(page)).toHaveCount(0);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(favorites(page)).toHaveCount(6);
  await page.setViewportSize(SIZES.phone);
  await expect(favorites(page)).toHaveCount(0);
});

test('both have the same CSS', () => {
  const [plain, react] = ['ledger', 'ledger-react'].map((name) => readFileSync(`templates/${name}/ledger.css`, 'utf8'));
  expect(react).toBe(plain!.replace('ledger.ts', 'Ledger.tsx'));
});
