// What a trader has set in the chart itself: colors, grid, legend and time zone.
import { expect, test, type Page } from '@playwright/test';
import type { ChartLook, ChartSettingsApi } from '../../src/menus/chart-settings.ts';
import type { ModuleEntry } from '../../src/module-types.ts';
import type { ChartOptions, Theme } from '../../src/types.ts';
import { colored, nextFrame, open } from './chart-setup.ts';
import { choiceIn } from './choose.ts';
import { errors, rows } from './modules-setup.ts';

declare global {
  interface Window {
    look: ChartSettingsApi;
    lookModule: ModuleEntry;
    useTheme(theme: Theme): void;
  }
}

const GRID = '#404040';

interface Options extends Pick<ChartOptions, 'grid' | 'legend' | 'timezone'> {
  theme?: 'light' | 'dark' | Partial<Theme>;
  zone?: string; // of the symbol
}

/** Without a theme the pure colors of the tests. */
async function mountLook(page: Page, { theme, zone, ...chart }: Options = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ theme, zone, chart }) => {
      const { harness } = window;
      const { chartSettings, colors, mount, volume } = harness;
      window.lookModule = chartSettings();
      const own = [window.lookModule, volume({ color: 'direction' })];
      const first = typeof theme === 'string' ? harness[theme] : { ...colors, ...theme };
      const info = zone === undefined ? {} : { timezone: zone };
      window.chart = mount({ bare: true, info, chart: { ...chart, modules: [harness.theme(first), ...own] } });
      window.useTheme = (theme) => window.chart.chart.update({ modules: [harness.theme(theme), ...own] });
      window.look = (window.chart.chart.modules as unknown as { chartSettings: ChartSettingsApi }).chartSettings;
    },
    { theme, zone, chart },
  );
  await expect(page.locator('[data-part=legend]')).not.toHaveText(/^$/);
  await nextFrame(page);
}

async function set(page: Page, changes: Partial<ChartLook>): Promise<void> {
  await page.evaluate((changes) => window.look.set(changes), changes);
  await nextFrame(page);
}

const now = (page: Page) => page.evaluate(() => window.look.now);
const picture = (page: Page) => page.evaluate(() => window.chart.canvas('base').toDataURL());

test('grid off, then update({ grid }) of the page, then taken back', async ({ page }) => {
  await mountLook(page);
  const seen = async () => [await colored(page, GRID), await page.evaluate(() => window.look.from.grid)] as const;
  const [before] = await seen();
  expect(before).toBeGreaterThan(0);
  await set(page, { grid: false });
  expect(await seen()).toEqual([0, 'person']);
  await page.evaluate(() => window.chart.chart.update({ grid: { vertical: true, horizontal: true } }));
  await nextFrame(page);
  expect(await seen()).toEqual([0, 'person']);
  await set(page, { grid: undefined });
  const [after, from] = await seen();
  expect(after).toBeGreaterThan(before);
  expect(from).toBe('page');
});

test('a pair of colors for each theme', async ({ page }) => {
  await mountLook(page, { theme: 'dark' });
  await set(page, { upOnDark: '#00c8ff', upOnLight: '#0050aa' });
  const seen = async () => [await colored(page, '#00c8ff'), await colored(page, '#0050aa')].map((count) => count > 0);
  expect(await seen()).toEqual([true, false]);
  expect(await page.evaluate(() => window.chart.chart.state.theme.up)).toBe('#00c8ff');
  await page.evaluate(() => window.useTheme(window.harness.light));
  await nextFrame(page);
  expect(await seen()).toEqual([false, true]);
  await page.evaluate(() => window.useTheme(window.harness.dark));
  await nextFrame(page);
  expect(await seen()).toEqual([true, false]);
  expect(await errors(page)).toEqual([]);
});

test('`now` says what the page has until somebody sets it', async ({ page }) => {
  await mountLook(page, { theme: { background: '#ffffff', up: '#112233' }, timezone: 'UTC' });
  expect(await now(page)).toMatchObject({ upOnLight: '#112233', grid: true, legend: true, timezone: 'UTC' });
  const told = await page.evaluate(() => {
    let calls = -1; // the first one tells what is there
    window.look.watch(() => void calls++);
    window.chart.chart.update({ grid: false });
    return calls;
  });
  expect([told, (await now(page)).grid]).toEqual([1, false]);
});

test('colors of the page that are translucent stay as they are', async ({ page }) => {
  await mountLook(page, { theme: { up: 'rgba(47, 191, 143, 0.5)' }, grid: false });
  const before = await picture(page);
  await set(page, { downOnLight: '#123456', grid: false });
  expect(await picture(page)).toBe(before);
});

test('only vertical lines of the page: on, off and on again', async ({ page }) => {
  await mountLook(page, { grid: { vertical: true, horizontal: false } });
  const [before, count] = [await picture(page), await colored(page, GRID)];
  expect([count > 0, (await now(page)).grid]).toEqual([true, true]);
  await set(page, { grid: false });
  expect(await colored(page, GRID)).toBe(0);
  await set(page, { grid: true });
  expect(await picture(page)).toBe(before);
});

test('the legend without values, and back', async ({ page }) => {
  await mountLook(page);
  const legend = page.locator('[data-part=legend]');
  await expect(legend).toContainText('Close');
  await set(page, { legend: false });
  expect(await rows(page)).toEqual([]);
  await expect(legend).not.toContainText('Close');
  await expect(legend).toContainText('AAPL');
  await set(page, { legend: undefined });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^Volume/)]);
});

test.describe('on a computer in Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('local is the clock of this computer', async ({ page }) => {
    await mountLook(page, { zone: 'America/New_York' });
    await set(page, { timezone: 'local' });
    expect(await rows(page)).toContain('Tokyo');
    expect((await now(page)).timezone).toBe('local');
  });
});

test('the form shows a zone that the browser spells in another way, also if it was open before', async ({ page }) => {
  await mountLook(page);
  const button = page.getByRole('button', { name: 'Settings' });
  for (const timezone of ['UTC', 'Asia/Kolkata', 'Asia/Calcutta']) {
    await set(page, { timezone });
    await button.click();
    await expect(choiceIn(page, 'Time zone')).toContainText(timezone);
    await button.click();
  }
});

test('exchange over a page with UTC', async ({ page }) => {
  await mountLook(page, { zone: 'America/New_York', timezone: 'UTC' });
  expect(await rows(page)).not.toContain('New York');
  await set(page, { timezone: 'exchange' });
  expect(await rows(page)).toContain('New York');
});

test('what does not fit throws, and nothing changes', async ({ page }) => {
  await mountLook(page);
  const thrown = await page.evaluate(() => {
    const before = window.look.now;
    const wrong = [{ upOnDark: 'red' }, { timezone: 'Mars/Base', grid: false }].map((changes) => {
      try {
        window.look.set(changes);
      } catch (error) {
        return (error as Error).message;
      }
    });
    return { wrong, isSame: window.look.now === before };
  });
  expect(thrown.isSame).toBe(true);
  expect(thrown.wrong).toEqual([
    'chartSettings: "upOnDark" cannot be red: Not a color like #e0a030',
    expect.stringMatching(/^chartSettings: "timezone" cannot be used: .*Mars\/Base/),
  ]);
  expect(await errors(page)).toEqual([]);
});

test('two charts have their own, and the module that leaves and comes back has what was set', async ({ page }) => {
  await mountLook(page);
  await page.evaluate(() => {
    const { mount, colors, theme } = window.harness;
    window.charts = [mount({ bare: true, chart: { modules: [theme(colors), window.lookModule] } })];
  });
  await set(page, { grid: false });
  const other = () => page.evaluate((color) => window.harness.count(window.charts[0]!.canvas('base'), color), GRID);
  await expect.poll(other).toBeGreaterThan(0);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.theme(window.harness.colors)] }));
  await nextFrame(page);
  expect(await colored(page, GRID)).toBeGreaterThan(0);
  await page.evaluate(() => window.useTheme(window.harness.colors));
  await nextFrame(page);
  expect(await colored(page, GRID)).toBe(0);
});

test('loaded later: the chart is as the page has it, before and after', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { chartSettings, colors, mount, theme } = window.harness;
    let arrive = () => {};
    const late = () =>
      new Promise<ReturnType<typeof chartSettings>>(
        (resolve) => (arrive = () => resolve(chartSettings({ controls: false }))),
      );
    window.chart = mount({
      bare: true,
      chart: { grid: { vertical: true, horizontal: false }, modules: [theme(colors), late] },
    });
    const wait = async () => {
      for (let i = 0; i < 30; i++) {
        await new Promise(requestAnimationFrame);
      }
      return window.chart.canvas('base').toDataURL();
    };
    const before = await wait();
    arrive();
    await window.chart.chart.ready();
    return { isSame: (await wait()) === before, length: before.length };
  });
  expect(seen.isSame).toBe(true);
  expect(seen.length).toBeGreaterThan(1000);
});
