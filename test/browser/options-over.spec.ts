// What a module lays over the options of the page.
import { expect, test, type Page } from '@playwright/test';
import type { ModuleChart, ModuleEntry, OptionsOver } from '../../src/module-types.ts';
import type { Theme } from '../../src/types.ts';
import { colored, mount, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    over: ModuleChart;
    overModule: ModuleEntry;
  }
}

const [UP, DOWN, GRID] = ['#00ff00', '#ff0000', '#404040'];
const NEW_YORK = { timezone: 'America/New_York' };

/** A chart with a module that hands over what it gets. */
async function mountOver(page: Page, options: MountOptions = {}, withVolume = false): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ options, withVolume }) => {
      const { mount, volume } = window.harness;
      window.overModule = { name: 'over', attach: (chart) => void (window.over = chart) };
      const modules = [window.overModule, ...(withVolume ? [volume({ color: 'direction' })] : [])];
      window.chart = mount({ ...options, chart: { ...options.chart, modules } });
    },
    { options, withVolume },
  );
  await expect.poll(() => colored(page, UP)).toBeGreaterThan(0);
}

async function setOver(page: Page, over: OptionsOver | null): Promise<void> {
  await page.evaluate((over) => window.over.setOptions(over), over);
  await nextFrame(page);
}

const picture = (page: Page) =>
  page.evaluate(() => (['base', 'overlay'] as const).map((layer) => window.chart.canvas(layer).toDataURL()));

const spokenNotes = (page: Page, word: string) =>
  rows(page).then((texts) => texts.filter((text) => text === word).length);

test('without a call, and after the module has left, the picture is the one of before', async ({ page }) => {
  await mount(page);
  await expect.poll(() => colored(page, UP)).toBeGreaterThan(0);
  await nextFrame(page);
  const before = await picture(page);
  await mountOver(page);
  await nextFrame(page);
  expect(await picture(page)).toEqual(before);
  await setOver(page, { grid: false, up: '#00c8ff', down: '#ffb000', ...NEW_YORK, prices: false });
  expect(await picture(page)).not.toEqual(before);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await nextFrame(page);
  expect(await picture(page)).toEqual(before);
  expect(await errors(page)).toEqual([]);
});

test('a grid that is off stays off through update', async ({ page }) => {
  await mountOver(page);
  expect(await colored(page, GRID)).toBeGreaterThan(0);
  await setOver(page, { grid: false });
  expect(await colored(page, GRID)).toBe(0);
  await page.evaluate(() => {
    for (let i = 0; i < 20; i++) window.chart.chart.update({ grid: { vertical: true, horizontal: false } });
  });
  await nextFrame(page);
  expect(await colored(page, GRID)).toBe(0);
  await setOver(page, null);
  const vertical = await colored(page, GRID);
  expect(vertical).toBeGreaterThan(0);
  await page.evaluate(() => window.chart.chart.update({ grid: false }));
  await setOver(page, { grid: true });
  expect(await colored(page, GRID)).toBeGreaterThan(vertical);
});

test('the colors are in candles, volume, legend and state of the next frame', async ({ page }) => {
  await mountOver(page, {}, true);
  const seen = await page.evaluate(
    async ([up, down]) => {
      const { count } = window.harness;
      const base = window.chart.canvas('base');
      window.over.setOptions({ up: '#00c8ff', down: '#ffb000' });
      const { theme } = window.chart.chart.state;
      await new Promise(requestAnimationFrame);
      return {
        up: theme.up,
        down: theme.down,
        old: count(base, up!) + count(base, down!),
        isNew: count(base, '#00c8ff') > 0 && count(base, '#ffb000') > 0,
      };
    },
    [UP, DOWN],
  );
  expect(seen).toEqual({ up: '#00c8ff', down: '#ffb000', old: 0, isNew: true });
  const inLegend = await page
    .locator('[data-part=legend-row]', { hasText: 'Volume' })
    .evaluate((row) => [...row.querySelectorAll('*')].map((part) => getComputedStyle(part).backgroundImage));
  expect(inLegend).toContainEqual(expect.stringMatching(/rgb\((0, 200, 255|255, 176, 0)\)/));
  await setOver(page, null);
  expect(await colored(page, UP)).toBeGreaterThan(0);
  expect(await colored(page, '#00c8ff')).toBe(0);
});

test('what is wrong stays red', async ({ page }) => {
  await mountOver(page);
  const destructive = () =>
    page.evaluate(() => {
      const element = document.createElement('i');
      window.over.addElement('top', element);
      return getComputedStyle(element).getPropertyValue('--candlespan-destructive');
    });
  const before = await destructive();
  await setOver(page, { down: '#00c040' });
  expect(before).toBeTruthy();
  expect(await destructive()).toBe(before);
});

test('a theme that changes: no state and no frame has the pair of the other one', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { mount, theme, light, dark, count } = window.harness;
    const states: string[] = [];
    const frames = new Set<string>();
    const pair = ({ background, up }: Theme) => `${background} ${up}`;
    const module: ModuleEntry = {
      name: 'pairs',
      attach(chart) {
        chart.watchOptions(({ theme }) =>
          chart.setOptions({ up: theme.background === light.background ? '#0050aa' : '#00c8ff' }),
        );
        chart.watch((state) => void states.push(pair(state.theme)));
      },
    };
    window.chart = mount({ bare: true, chart: { modules: [theme(dark), module] } });
    const wait = async (rounds: number) => {
      for (let i = 0; i < rounds; i++) {
        await new Promise(requestAnimationFrame);
        const base = window.chart.canvas('base');
        const ups = ['#0050aa', '#00c8ff', light.up, dark.up].filter((color) => count(base, color) > 50);
        if (ups.length)
          frames.add(`${window.chart.box.querySelector<HTMLElement>('[role=group]')!.style.backgroundColor} ${ups}`);
      }
    };
    await wait(30);
    window.chart.chart.update({ modules: [theme(light), module] });
    await wait(10);
    window.chart.chart.update({ modules: [theme(dark), module] });
    await wait(10);
    return { states: [...new Set(states)], frames: [...frames], own: [dark.background, light.background] };
  });
  const [dark, light] = seen.own;
  // The very first one is told while the module is attached, when nobody has answered yet.
  expect(seen.states.slice(1)).toEqual([`${dark} #00c8ff`, `${light} #0050aa`]);
  expect(seen.frames).toHaveLength(2);
  expect(seen.frames[0]).toMatch(/ #00c8ff$/);
  expect(seen.frames[1]).toBe('rgb(255, 255, 255) #0050aa');
  expect(await errors(page)).toEqual([]);
});

test('modules over legend: false: only their values', async ({ page }) => {
  await mountOver(page, { chart: { legend: false } }, true);
  expect(await rows(page)).toEqual([]);
  await setOver(page, { modules: true });
  await expect.poll(() => rows(page)).toEqual([expect.stringContaining('Volume')]);
  await expect(page.locator('[data-part=legend]')).toHaveText('');
});

test('another time zone: the axis has it, and the legend its name', async ({ page }) => {
  await recordTexts(page);
  const step = 3_600_000;
  await mountOver(page, { step, chart: { interval: '1h', timezone: 'UTC' } });
  const axis = () =>
    page.evaluate(async () => {
      const { texts } = window as unknown as { texts: { text: string }[] };
      texts.length = 0;
      window.over.redraw();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      // Without the prices: a note in the legend takes room from them.
      return texts.map(({ text }) => text).filter((text) => !/^\d+\.\d\d$/.test(text));
    });
  const utc = await axis();
  expect(await spokenNotes(page, 'New York')).toBe(0);
  await setOver(page, NEW_YORK);
  expect(await spokenNotes(page, 'New York')).toBe(1);
  const there = await axis();
  expect(there).not.toEqual(utc);
  await setOver(page, null);
  expect(await axis()).toEqual(utc);
  await page.evaluate((zone) => window.chart.chart.update(zone), NEW_YORK);
  expect(await axis()).toEqual(there);
  expect(await spokenNotes(page, 'New York')).toBe(0);
});

test("'exchange' over a time zone of the page, on a narrow chart too", async ({ page }) => {
  await mountOver(page, { width: 390, info: NEW_YORK, chart: { timezone: 'UTC' } });
  await setOver(page, { timezone: 'exchange' });
  expect(await spokenNotes(page, 'New York')).toBe(1);
});

test('without WebGL2: a module still hears of the page, and does no harm', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const heard = await page.evaluate(() => {
    const heard: unknown[] = [];
    const module: ModuleEntry = {
      name: 'over',
      attach(chart) {
        chart.setOptions({ grid: false, up: '#00c8ff', timezone: 'UTC' });
        chart.watchOptions(({ grid, timezone }) => void heard.push([grid, timezone]));
      },
    };
    window.chart = window.harness.mount({ bare: true, chart: { modules: [module] } });
    window.chart.chart.update({ timezone: 'Europe/Warsaw', grid: false });
    return heard;
  });
  expect(heard).toEqual([
    [true, undefined],
    [false, 'Europe/Warsaw'],
  ]);
  expect(await errors(page)).toEqual([expect.stringContaining('webgl')]);
});

test('a listener that destroys the chart, or gives it another symbol', async ({ page }) => {
  await mountOver(page);
  const symbol = await page.evaluate(() => {
    let calls = 0;
    window.over.watchOptions(() => {
      if (++calls === 2) window.over.update({ interval: '1h' });
      if (calls === 3) window.chart.chart.destroy();
    });
    window.chart.chart.update({ grid: false });
    const { interval } = window.chart.chart.state;
    window.chart.chart.update({ legend: false });
    return interval;
  });
  expect(symbol).toBe('1h');
  expect(await page.evaluate(() => window.chart.box.children.length)).toBe(0);
  expect(await errors(page)).toEqual([]);
});
