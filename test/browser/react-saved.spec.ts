// What a trader has set, over renders, Strict Mode and an Activity around the chart.
import { expect, type Page } from '@playwright/test';
import type { CandlespanChartProps } from '../../src/react.ts';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { onEachReact, open, test } from './react-setup.ts';
import { heightOf, now, prepareSaving, saves, testSaved } from './wrapper-saved.ts';

type VolumeApi = SettingsApi<VolumeSettings>;
/** `plotWidth` is 0 until the first frame, and nothing can be zoomed before it. */
type Zoom = { zoomBy(x: number, factor: number): void; plotWidth(): number };
type Surroundings = 'nothing' | 'StrictMode' | 'Activity';

declare global {
  interface Window {
    shown: boolean;
    earlier: React.ReactElement | undefined; // beside the chart, before it
  }
}

/** A chart with volume in window.app. The props are JSON, `note` gives it window.note as `onSave`. */
async function mountSaving(
  page: Page,
  version: number,
  props: Pick<CandlespanChartProps, 'saved' | 'barWidth'>,
  note = true,
  around: Surroundings = 'nothing',
) {
  await open(page, version);
  await prepareSaving(page);
  await page.evaluate(
    ({ props, note, around }) => {
      const { react } = window;
      window.shown = true;
      const wrap = (tree: React.ReactElement) => {
        const mode = window.shown ? 'visible' : 'hidden';
        if (around === 'StrictMode') {
          return react.createElement(react.StrictMode, null, tree);
        }
        if (around === 'Activity') {
          return react.createElement(react.Activity, { mode, children: tree });
        }
        return react.createElement(react.Fragment, null, window.earlier, tree);
      };
      window.app = react.mount(window.savingProps(props, note), { wrap });
    },
    { props, note, around },
  );
}

/** Hides the chart and shows it again. */
async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (window.shown of [false, true]) {
      window.app.set({});
    }
  });
}

onEachReact((version) => {
  testSaved((page) => open(page, version));

  test('a change in the render that takes onSave away: the old one has it', async ({ page }) => {
    await mountSaving(page, version, {});
    await page.evaluate(() => {
      const { app, react, volumeOf } = window;
      // The effect of a sibling before the chart runs before that of the chart.
      const Earlier = () => {
        react.useLayoutEffect(() => volumeOf().set({ height: 0.4 }));
        return null;
      };
      window.earlier = react.createElement(Earlier);
      app.set({ onSave: undefined });
    });
    expect(await saves(page)).toEqual([[heightOf(0.4), {}]]);
  });

  test('Strict Mode: one chart in the end, with what was saved, and a change is told once', async ({ page }) => {
    await mountSaving(page, version, { saved: heightOf(0.4), barWidth: 20 }, true, 'StrictMode');
    await expect(page.locator('[role=group]')).toHaveCount(1);
    expect(await now(page)).toEqual([0.4, 20]);
    await page.evaluate(() => window.volumeOf().set({ height: 0.5 }));
    expect(await saves(page)).toEqual([[heightOf(0.5), heightOf(0.4)]]);
  });

  test('another key: the chart of the next trader has nothing of the one before, whose text stays', async ({
    page,
  }) => {
    await open(page, version);
    const seen = await page.evaluate(() => {
      const { react, harness } = window;
      const { CandlespanChart, createElement, useMemo } = react;
      const datafeed = react.feed();
      const modules = [harness.volume()];
      const current: { chart: { modules: object } | null } = { chart: null };
      function TraderChart({ userId }: { userId: string }) {
        const mine = useMemo(() => harness.localSaved(userId, 'main'), [userId]);
        const ref = (chart: typeof current.chart) => void (current.chart = chart);
        const props = { symbol: 'AAPL', interval: '1D', datafeed, modules, ref } as const;
        return createElement(CandlespanChart, { ...props, saved: mine.saved, onSave: mine.save });
      }
      const page = (userId: string) => createElement(TraderChart, { key: userId, userId });
      const root = react.mountTree(page('u1'), { charts: 0 });
      const volume = () => (current.chart!.modules as { volume: VolumeApi }).volume;
      volume().set({ height: 0.4 });
      const before = localStorage.getItem('candlespan/u1/chart/main');
      root.render(page('u2'));
      const from = volume().from.height;
      volume().set({ opacity: 0.9 });
      const same = before === localStorage.getItem('candlespan/u1/chart/main');
      return [from, same, ...['u1', 'u2'].map((user) => harness.localSaved(user, 'main').saved)];
    });
    expect(seen).toEqual(['page', true, heightOf(0.4), { layout: { volume: { opacity: 0.9 } } }]);
  });

  test('a page that keeps the zoom and hands it back: one render per rest, and no loop', async ({ page }) => {
    await open(page, version);
    const seen = await page.evaluate(async () => {
      const { react } = window;
      window.app = react.mount(
        {},
        {
          useProps(props) {
            const [barWidth, keep] = react.useState(20);
            return { ...props, barWidth, onChange: (state) => keep(state.barWidth) };
          },
        },
      );
      const { app } = window;
      const { controls } = app.ref.current as unknown as { controls: Zoom };
      while (!app.ref.current!.state.live || !controls.plotWidth()) {
        await new Promise(requestAnimationFrame);
      }
      const before = app.seen.parent;
      controls.zoomBy(400, 1.2);
      controls.zoomBy(400, 1.25);
      while (app.seen.parent === before) {
        await new Promise(requestAnimationFrame);
      }
      // And no other one after it.
      await new Promise((resolve) => setTimeout(resolve, 700));
      return [app.seen.parent - before, app.ref.current!.state.barWidth, app.seen.charts];
    });
    expect(seen).toEqual([1, 30, 1]);
  });

  if (version < 19) {
    return;
  }

  test('hidden and shown again by an Activity: the chart has what the trader has set, and the zoom', async ({
    page,
  }) => {
    await mountSaving(page, version, { saved: heightOf(0.4), barWidth: 20 }, true, 'Activity');
    await page.evaluate(async () => {
      window.volumeOf().set({ height: 0.5 });
      const { controls } = window.app.ref.current as unknown as { controls: Zoom };
      while (!controls.plotWidth()) {
        await new Promise(requestAnimationFrame);
      }
      controls.zoomBy(400, 1.5);
    });
    await comeBack(page);
    expect(await page.evaluate(() => window.app.seen.charts)).toBe(2);
    expect(await now(page)).toEqual([0.5, 30]);
    expect(await saves(page)).toHaveLength(1);
  });

  test('onSave throws until the chart is hidden: after it, both changes are in one call with the old before', async ({
    page,
    logged,
  }) => {
    await mountSaving(page, version, { saved: heightOf(0.4) }, true, 'Activity');
    await page.evaluate(() => {
      window.disk.isFull = true;
      window.volumeOf().set({ height: 0.5 });
    });
    await page.evaluate(() => {
      for (window.shown of [false, true]) {
        window.app.set({});
        window.disk.isFull = false;
      }
      window.volumeOf().set({ opacity: 0.9 });
    });
    expect(await saves(page)).toEqual([[heightOf(0.5, { opacity: 0.9 }), heightOf(0.4)]]);
    // While it was destroyed it tried once more, and the page hears of nothing any more.
    expect(logged.splice(0)).toHaveLength(1);
  });

  test('no onSave, a change, hidden and shown again, then an onSave: it hears of the change', async ({ page }) => {
    await mountSaving(page, version, {}, false, 'Activity');
    await page.evaluate(() => window.volumeOf().set({ height: 0.4 }));
    await comeBack(page);
    await page.evaluate(() => window.app.set({ onSave: window.note }));
    expect(await saves(page)).toEqual([[heightOf(0.4), {}]]);
  });
});
