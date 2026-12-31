// Another symbol starts on a price scale of its own, whatever the trader does with the axis at that moment.
import { expect, test, type Page } from '@playwright/test';
import { colored, nextFrame } from './chart-setup.ts';
import { at, ready, shown } from './input-setup.ts';

/** A chart of prices around 40,100. The key E shows a symbol around 100, whose bars the datafeed has at hand. */
async function open(page: Page): Promise<void> {
  await ready(page, { priceOffset: 40_000 });
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.addEventListener('keydown', ({ key }) => {
      if (key === 'e') {
        chart.update({ symbol: 'EURUSD' });
      }
    });
  });
}

async function expectNewScale(page: Page): Promise<void> {
  await nextFrame(page);
  await expect(page.locator('[data-part=legend]')).toContainText('Close\u00a01');
  expect((await shown(page)).range.max).toBeLessThan(1000);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
}

test('a symbol that comes during a drag of the price axis', async ({ page }) => {
  await open(page);
  // Asked for once: a mouse sends its moves without a pause, at least one for each frame.
  const [x, y] = await at(page, 780, 200);
  await page.mouse.move(x, y);
  await page.mouse.down();
  let pressed: Promise<void> | undefined;
  for (let i = 0; i < 60; i++) {
    if (i === 30) {
      pressed = page.keyboard.press('e');
    }
    await page.mouse.move(x, y + (i % 20));
  }
  await pressed;
  await page.mouse.up();
  await expectNewScale(page);
});

// The same without a race: the event comes when the bars are there and before the next frame.
for (const [from, inFrame] of [
  ['the page', false],
  ['a layer that is being drawn', true],
] as const) {
  test(`a wheel on the axis between the bars of the new symbol and their first frame, asked for by ${from}`, async ({
    page,
  }) => {
    await open(page);
    const frames = await page.evaluate(async (inFrame) => {
      const { chart, box } = window.chart;
      const change = () => chart.update({ symbol: 'EURUSD' });
      let isAsked = false;
      if (inFrame) {
        const draw = () => {
          if (isAsked) {
            return;
          }
          isAsked = true;
          change();
        };
        chart.update({ modules: [window.harness.study('own', { layer: { draw } })] });
        while (!isAsked) {
          await new Promise(requestAnimationFrame);
        }
      } else {
        change();
      }
      let frames = 0;
      requestAnimationFrame(() => frames++);
      for (let i = 0; i < 1000 && !chart.state.info; i++) {
        await Promise.resolve();
      }
      const root = box.querySelector('[role=group]')!;
      const { right, top } = root.getBoundingClientRect();
      root.dispatchEvent(
        new WheelEvent('wheel', {
          clientX: right - 20,
          clientY: top + 200,
          deltaY: 2,
          bubbles: true,
          cancelable: true,
        }),
      );
      return frames;
    }, inFrame);
    expect(frames).toBe(0);
    await expectNewScale(page);
  });
}
