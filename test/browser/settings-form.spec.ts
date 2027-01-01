// The form "Settings": what a trader sets in the chart and in every module, beside the chart.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ChartSettingsApi } from '../../src/menus/chart-settings.ts';
import type { AnyModule, ChartModule } from '../../src/module-types.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { nextFrame, open } from './chart-setup.ts';
import { choiceIn, choose } from './choose.ts';
import { errors } from './modules-setup.ts';

interface Setup {
  width?: number;
  height?: number;
  theme?: 'dark' | 'light';
  polish?: boolean;
  fixed?: string[];
}

/** With a module of a stranger. The page swaps the theme with `useTheme`. */
async function mount(
  page: Page,
  { width = 900, height = 620, theme = 'dark', polish = false, fixed }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ width, height, theme, polish, fixed }) => {
      const { harness } = window;
      const levels: ChartModule<'levels', never, { width: number; name: string }> = {
        name: 'levels',
        title: 'Levels',
        settings: {
          width: { type: 'integer', label: 'Width', default: 2, min: 1, max: 9 },
          name: { type: 'text', label: 'Name', default: 'Mine' },
        },
        attach() {},
      };
      const own = [
        harness.volume(),
        harness.language(polish ? harness.pl : { locale: 'en-US' }),
        harness.chartSettings(),
        levels,
        harness.navigation(),
      ] as AnyModule[];
      const modules = (theme: 'dark' | 'light') => [harness.theme(harness[theme]), ...own];
      window.chart = harness.mount({
        width,
        height,
        bare: true,
        bars: 300,
        chart: { modules: modules(theme), fixed: fixed as never },
      });
      Object.assign(window, {
        useTheme: (theme: 'dark' | 'light') => window.chart.chart.update({ modules: modules(theme) }),
      });
    },
    { width, height, theme, polish, fixed },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

const opener = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true });
const form = (page: Page) => page.locator('[data-part=settings]');
const section = (page: Page, name: string) => form(page).getByRole('group', { name, exact: true });
const saved = (page: Page) => page.evaluate(() => window.chart.chart.saved as SavedChart);
const closeTop = (page: Page) => page.evaluate(() => window.chart.chart.closeTop());
const pick = (field: Locator, color: string) =>
  field.evaluate((input: HTMLInputElement, color) => {
    input.value = color;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, color);

test('beside the chart, what is set counts at once, and "Default" takes it back', async ({ page }) => {
  await mount(page);
  await opener(page).click();
  await expect(form(page)).toBeFocused();
  await expect(form(page).getByRole('group')).toHaveCount(3);
  const [chart, beside] = [await page.locator('canvas').first().boundingBox(), await form(page).boundingBox()];
  expect(beside!.x).toBeGreaterThanOrEqual(chart!.x + chart!.width);

  const own = section(page, 'Chart');
  const reset = own.getByRole('button', { name: 'Default: Grid' });
  await expect(reset).toBeHidden();
  await own.getByRole('switch', { name: 'Grid' }).click();
  expect(await saved(page)).toEqual({ person: { chartSettings: { grid: false } } });
  await reset.click();
  await expect(own.getByRole('switch', { name: 'Grid' })).toBeFocused();
  await expect(reset).toBeHidden();
  expect(await saved(page)).toEqual({});

  await choose(choiceIn(own, 'Time zone'), 'Asia/Tokyo');
  expect(await page.evaluate(() => window.chart.chart.state.timezone)).toBe('Asia/Tokyo');
  await choose(choiceIn(section(page, 'Volume'), 'Place'), 'Behind the candles');
  expect(await saved(page)).toMatchObject({ layout: { volume: { pane: 'main' } } });
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('a number counts with Enter or when its field is left, and one that does not fit is not taken', async ({
  page,
}) => {
  await mount(page);
  await opener(page).click();
  const field = section(page, 'Levels').getByLabel('Width', { exact: true });
  await field.fill('5');
  expect(await saved(page)).toEqual({});
  await field.press('Enter');
  expect(await saved(page)).toEqual({ layout: { levels: { width: 5 } } });
  await field.fill('12');
  await section(page, 'Levels').getByLabel('Name', { exact: true }).fill('Yours');
  await expect(section(page, 'Levels')).toContainText('At most 9');
  await expect(field).toHaveValue('12');
  await page.locator('canvas[data-layer=overlay]').click({ position: { x: 200, y: 200 } });
  expect(await saved(page)).toEqual({ layout: { levels: { width: 5, name: 'Yours' } } });
  await section(page, 'Levels').getByRole('button', { name: 'Default: Width' }).click();
  await expect(field).toHaveValue('2');
  await expect(section(page, 'Levels')).not.toContainText('At most');
});

test('the colors of this theme, one that is hard to see, and those of this chart alone', async ({ page }) => {
  await mount(page);
  await opener(page).click();
  const own = section(page, 'Chart');
  // Those of the other kind of theme are hidden.
  const color = (name: string) => own.getByLabel(new RegExp(`^${name}: #`)).locator('visible=true');
  const rising = color('Rising');
  await expect(rising).toHaveCount(1);
  await pick(rising, '#22cc88');
  await expect(own).not.toContainText('Hard to see');
  expect(await page.evaluate(() => window.chart.chart.state.theme.up)).toBe('#22cc88');
  await pick(color('Falling'), '#22cc99');
  await expect(own.getByText('Hard to see')).toHaveCount(2);
  await own.getByRole('switch', { name: 'Colors only in this chart' }).click();
  await pick(color('Falling'), '#ee4455');
  expect(await saved(page)).toMatchObject({
    layout: { chartSettings: { upOnDark: '#22cc88', downOnDark: '#ee4455' } },
    person: { chartSettings: { upOnDark: '#22cc88', downOnDark: '#22cc99' } },
  });
  await own.getByRole('switch', { name: 'Colors only in this chart' }).click();
  await expect(color('Falling')).toHaveText('#22cc99');
  await page.evaluate(() => (window as unknown as { useTheme(theme: string): void }).useTheme('light'));
  await expect(rising).not.toHaveText('#22cc88');
});

test('what others change, what the page has fixed, and a module that leaves', async ({ page }) => {
  await mount(page, { fixed: ['chartSettings.grid', 'levels.width', 'levels.name'] });
  await opener(page).click();
  await expect(section(page, 'Chart').getByRole('switch', { name: 'Grid' })).toBeHidden();
  await expect(form(page).getByRole('group')).toHaveCount(2);
  await page.evaluate(() =>
    (window.chart.chart.modules as unknown as { volume: SettingsApi<VolumeSettings> }).volume.set({ height: 0.4 }),
  );
  const height = section(page, 'Volume').getByLabel('Height', { exact: true });
  await expect(height).toHaveValue('40%');
  // With the sign or without it. What is stored is the share.
  await height.fill('35');
  await height.press('Enter');
  await expect(height).toHaveValue('35%');
  expect((await saved(page)).layout).toMatchObject({ volume: { height: 0.35 } });
  await height.fill('300 %');
  await height.press('Enter');
  await expect(section(page, 'Volume')).toContainText('At most 100%');
  await page.evaluate(() => window.chart.chart.update({ fixed: [] }));
  await expect(form(page).getByRole('group')).toHaveCount(3);
  expect(
    await page.evaluate(
      () => (window.chart.chart.modules as unknown as { chartSettings: ChartSettingsApi }).chartSettings.isOpen,
    ),
  ).toBe(true);
});

test('a Back key closes what was opened last, one after the other', async ({ page }) => {
  await mount(page);
  expect(await closeTop(page)).toBe(false);
  await opener(page).click();
  await page.getByRole('button', { name: /date/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await closeTop(page)).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(form(page)).toBeVisible();
  expect(await closeTop(page)).toBe(true);
  await expect(form(page)).toHaveCount(0);
  expect(await closeTop(page)).toBe(false);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('below the chart, which stays in view', async ({ page }) => {
    await mount(page, { width: 390, height: 760, polish: true });
    await page.getByRole('button', { name: 'Ustawienia' }).tap();
    const [chart, below] = [await page.locator('canvas').first().boundingBox(), await form(page).boundingBox()];
    expect(below!.y).toBeGreaterThanOrEqual(chart!.y + chart!.height);
    expect(chart!.height).toBeGreaterThan(150);
    await expect(form(page).getByRole('group', { name: 'Wolumen' })).toBeAttached();
    expect(await form(page).evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
  });
});

test('`controls: false`: no button and nothing in the context menu, only the page opens the form', async ({ page }) => {
  for (const controls of [true, false]) {
    await open(page);
    await page.evaluate((controls) => {
      const { chartSettings, contextMenu, mount, navigation } = window.harness;
      const modules = [contextMenu(), navigation(), chartSettings({ controls })] as AnyModule[];
      window.chart = mount({ width: 900, height: 500, chart: { modules } });
    }, controls);
    await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
    await expect(opener(page)).toHaveCount(controls ? 1 : 0);
    const { x, y } = (await page.locator('[aria-roledescription=chart]').boundingBox())!;
    await page.mouse.click(x + 300, y + 250, { button: 'right' });
    await expect(page.getByRole('menuitem', { name: /^Copy price/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Settings', exact: true })).toHaveCount(controls ? 1 : 0);
  }
  await page.evaluate(() =>
    (window.chart.chart.modules as unknown as { chartSettings: ChartSettingsApi }).chartSettings.open(),
  );
  await expect(form(page)).toBeVisible();
});
