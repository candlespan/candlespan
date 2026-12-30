// When the chart begins and ends. For every wrapper.
import { expect } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import { calls, mountLive, seen, test, type Open } from './wrapper-setup.ts';

export function testLife(open: Open): void {
  test('unmount while loading', async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const { wrapper, harness } = window;
      let arrive = () => {};
      const bars = harness.generateBars(120);
      const datafeed = wrapper.feed({ pages: [new Promise((resolve) => (arrive = () => resolve(bars)))] });
      const states: string[] = [];
      const app = wrapper.mount({ datafeed, onChange: ({ status }) => states.push(status) });
      await new Promise((resolve) => setTimeout(resolve, 50));
      await app.unmount();
      const aborted = datafeed.signals.map((signal) => signal.aborted);
      arrive();
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { calls: datafeed.calls, aborted, states };
    });
    expect(result).toEqual({ calls: ['resolve AAPL', 'bars latest'], aborted: [true, true], states: [] });
  });

  test('hide with display: none and show again: the same chart, no request', async ({ page }) => {
    await mountLive(page, open);
    // The first frame asks for older bars, and it can come after the chart is live.
    await expect.poll(() => calls(page)).toContainEqual(expect.stringMatching(/^bars before /));
    const requests = await calls(page);
    await page.evaluate(() => window.app.set({ style: { ...window.wrapper.style, display: 'none' } }));
    await expect(page.locator('[role=group]')).toBeHidden();
    await page.evaluate(() => window.app.set({ style: window.wrapper.style }));
    await expect(page.locator('[role=group]')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.harness.count(window.app.canvas(), '#00ff00')))
      .toBeGreaterThan(0);
    expect(await calls(page)).toEqual(requests);
    expect((await seen(page)).charts).toBe(1);
  });

  test('gone and there again by a condition: another chart with the indicators that the trader added', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      const { wrapper, harness } = window;
      const modules = [harness.indicators({ available: [harness.sma, harness.rsi], initial: [{ id: 'sma' }] })];
      window.app = wrapper.mount({
        modules,
        onSave: (saved) => void (window.app.props = { ...window.app.props, saved }),
      });
    });
    const active = () =>
      page.evaluate(() =>
        (window.app.ref.current!.modules as unknown as { indicators: IndicatorsApi }).indicators.active.map(
          ({ id }) => id,
        ),
      );
    await page.evaluate(
      () =>
        void (window.app.ref.current!.modules as unknown as { indicators: IndicatorsApi }).indicators.add({
          id: 'rsi',
        }),
    );
    expect(await active()).toEqual(['sma', 'rsi']);
    await page.evaluate(() => window.app.show(false));
    expect(await page.evaluate(() => window.app.ref.current)).toBeNull();
    await page.evaluate(() => window.app.show(true));
    expect((await seen(page)).charts).toBe(2);
    expect(await active()).toEqual(['sma', 'rsi']);
  });
}
