// What a trader has set, and who hears of it. For every wrapper.
import { expect, type Page } from '@playwright/test';
import type { ChartOptions } from '../../src/index.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import type { PageProps } from './wrapper-page.ts';
import { test, type Open } from './wrapper-setup.ts';

type Start = Pick<ChartOptions, 'saved' | 'barWidth'>;

declare global {
  interface Window {
    saves: [now: SavedChart, before: SavedChart][];
    failures: string[];
    disk: { isFull: boolean };
    note(now: SavedChart, before: SavedChart): void; // an `onSave` that a full disk refuses
    savingProps(start: Start, note: boolean): Partial<PageProps>;
    volumeOf(): SettingsApi<VolumeSettings>;
    widthOf(): number;
  }
}

export const heightOf = (height: number, more?: object) => ({ layout: { volume: { height, ...more } } });

/** What a chart with volume needs that writes what it tells into the window. */
export const prepareSaving = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { saves: [], failures: [], disk: { isFull: false } });
    window.note = (now, before) => {
      if (window.disk.isFull) {
        throw new Error('quota');
      }
      window.saves.push([now, before]);
    };
    window.savingProps = (start, note) => ({
      ...start,
      modules: [window.harness.volume()],
      onError: ({ code, message }) => void window.failures.push(`${code} ${message}`),
      ...(note && { onSave: window.note }),
    });
    window.volumeOf = () =>
      (window.app.ref.current!.modules as unknown as { volume: SettingsApi<VolumeSettings> }).volume;
    window.widthOf = () => window.app.ref.current!.state.barWidth;
  });

/** That chart in window.app. `note` gives it window.note as `onSave`. */
async function mountSaving(page: Page, open: Open, start: Start, note = true): Promise<void> {
  await open(page);
  await prepareSaving(page);
  await page.evaluate(({ start, note }) => void (window.app = window.wrapper.mount(window.savingProps(start, note))), {
    start,
    note,
  });
}

export const saves = (page: Page) => page.evaluate(() => window.saves);
export const now = (page: Page) => page.evaluate(() => [window.volumeOf().now.height, window.widthOf()]);

export function testSaved(open: Open): void {
  test('1,000 renders with a new `saved` each: one chart, and nothing is told', async ({ page }) => {
    await mountSaving(page, open, { saved: heightOf(0.4), barWidth: 20 });
    const seen = await page.evaluate(async () => {
      const { current } = window.app.ref;
      for (let i = 0; i < 1000; i++) {
        await window.app.set({ saved: { layout: { volume: { height: 0.3 } } }, barWidth: 12 });
      }
      return [current === window.app.ref.current, window.app.seen.charts, window.saves.length, window.failures];
    });
    expect(seen).toEqual([true, 1, 0, []]);
    expect(await now(page)).toEqual([0.4, 20]);
  });

  test('an inline onSave: the newest one is called', async ({ page }) => {
    await mountSaving(page, open, {}, false);
    const called = await page.evaluate(async () => {
      const called: number[] = [];
      for (const name of [1, 2, 3]) {
        await window.app.set({ onSave: () => void called.push(name) });
      }
      window.volumeOf().set({ height: 0.4 });
      return called;
    });
    expect(called).toEqual([3]);
  });

  test('without onSave, then with one, then without: it hears of all changes since the last call', async ({ page }) => {
    await mountSaving(page, open, {}, false);
    await page.evaluate(async () => {
      const { app, note, volumeOf } = window;
      volumeOf().set({ height: 0.4 });
      await app.set({ onSave: note });
      await app.set({ onSave: undefined });
      volumeOf().set({ height: 0.5 });
      volumeOf().set({ height: 0.6 });
      await app.set({ onSave: note });
    });
    expect(await saves(page)).toEqual([
      [heightOf(0.4), {}],
      [heightOf(0.6), heightOf(0.4)],
    ]);
  });

  test('onSave throws: onError has it once, also when the page renders for it', async ({ page }) => {
    await mountSaving(page, open, {});
    const failures = await page.evaluate(async () => {
      const { app, disk, failures, volumeOf } = window;
      await app.set({
        onError({ code }) {
          failures.push(code);
          queueMicrotask(() => app.set({ onSave: (now, before) => window.note(now, before) }));
        },
      });
      disk.isFull = true;
      volumeOf().set({ height: 0.4 });
      await new Promise((resolve) => setTimeout(resolve, 100));
      return failures;
    });
    expect(failures).toEqual(['save-failed']);
  });

  test('hidden and shown again by a condition: the new chart has what the prop says then', async ({ page }) => {
    await mountSaving(page, open, { saved: heightOf(0.4), barWidth: 20 });
    await page.evaluate(() => {
      window.volumeOf().set({ height: 0.5 });
      window.app.props = { ...window.app.props, saved: { layout: { volume: { height: 0.3 } } }, barWidth: 12 };
    });
    await page.evaluate(() => window.app.show(false));
    await page.evaluate(() => window.app.show(true));
    expect(await now(page)).toEqual([0.3, 12]);
  });
}
