// The list of modules, and what a module changes behind the back of the page. For every wrapper.
import { expect } from '@playwright/test';
import type { ModuleEntry } from '../../src/module-types.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { countFrames, nextFrame } from './chart-setup.ts';
import type {} from './modules-setup.ts';
import { calls, expectLive, test, type Open } from './wrapper-setup.ts';

export function testModules(open: Open): void {
  test('another volume({ height }) in a render keeps what the trader has set, and Default shows that of the page', async ({
    page,
  }) => {
    await open(page);
    const heights = await page.evaluate(async () => {
      const { wrapper, harness } = window;
      const app = wrapper.mount({ modules: [harness.volume({ height: 0.2 })] });
      const api = () => (app.ref.current!.modules as unknown as { volume: SettingsApi<VolumeSettings> }).volume;
      const heights = [api().now.height];
      api().set({ height: 0.5 });
      await app.set({ modules: [harness.volume({ height: 0.3 })] });
      heights.push(api().now.height);
      api().set({ height: undefined });
      return [...heights, api().now.height];
    });
    expect(heights).toEqual([0.2, 0.5, 0.3]);
  });

  test('modules: one added, one removed, the kept one is not attached again', async ({ page }) => {
    await countFrames(page);
    await open(page);
    await page.evaluate(() => {
      const { wrapper, harness } = window;
      window.studies = ['old', 'kept', 'new'].map((name) => harness.study(name));
      window.app = wrapper.mount({ modules: [...wrapper.look(), ...window.studies.slice(0, 2)] });
    });
    await expectLive(page);
    await nextFrame(page);
    const requests = await calls(page);
    const frames = await page.evaluate(async () => {
      const { frameRequests: before } = window as unknown as { frameRequests: number };
      await window.app.set({ modules: [...window.wrapper.look(), ...window.studies.slice(1)] });
      return (window as unknown as { frameRequests: number }).frameRequests - before;
    });
    expect(frames).toBe(1);
    await nextFrame(page);
    expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([
      [1, 1],
      [1, 0],
      [1, 0],
    ]);
    await expect(page.locator('[data-part=legend-row]')).toHaveText([/^kept\d/, /^new\d/]);
    expect(await calls(page)).toEqual(requests);
  });

  test('an inline list of what is fixed through 20 renders: the module hears of it once', async ({ page }) => {
    await open(page);
    const seen = await page.evaluate(async () => {
      const { wrapper, harness } = window;
      const app = wrapper.mount({ modules: [harness.volume()] });
      const { volume } = (await app.ref.current!.ready()) as unknown as { volume: SettingsApi<VolumeSettings> };
      volume.set({ height: 0.5 });
      let calls = -1; // the first one is at once
      volume.watch(() => void calls++);
      for (let i = 0; i < 20; i++) {
        await app.set({ fixed: ['volume.height'] });
      }
      return [calls, volume.now.height, volume.from.height];
    });
    expect(seen).toEqual([1, 0.2, 'page']);
  });

  test('a grid that a module has turned off stays off through 20 renders with an inline grid', async ({ page }) => {
    await open(page);
    const drawn = await page.evaluate(async () => {
      const { wrapper, harness } = window;
      const quiet: ModuleEntry = { name: 'quiet', attach: (chart) => chart.setOptions({ grid: false }) };
      const look = wrapper.look();
      const app = wrapper.mount({ modules: [...look, quiet] });
      for (let i = 0; i < 20; i++) {
        await app.set({ grid: { vertical: true, horizontal: true } });
      }
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame);
      }
      const count = () => harness.count(app.canvas(), harness.colors.grid);
      const off = count();
      await app.set({ modules: look });
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame);
      }
      return { off, on: count() > 0 };
    });
    expect(drawn).toEqual({ off: 0, on: true });
  });

  test('a render without a new symbol leaves the one that a module has chosen', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      window.studies = [window.harness.study('search')];
      window.app = window.wrapper.mount({ modules: window.studies });
    });
    await expectLive(page);
    const symbol = await page.evaluate(async () => {
      window.studies[0]!.seen.chart!.update({ symbol: 'MSFT' });
      await window.app.set({ className: 'other', timezone: 'UTC' });
      return window.app.ref.current!.state.symbol;
    });
    expect(symbol).toBe('MSFT');
  });
}
