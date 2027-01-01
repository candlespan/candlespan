// Elements of modules that the chart moves with a value: where the focus goes, and what a page may do when it hears of that.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import { colored, nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';
import { mountPinned, offBy, pin } from './pinned-setup.ts';

const root = (page: Page) => page.locator('[aria-roledescription]');
const go = (page: Page) => page.getByRole('button', { name: 'Go' });

const endings: Record<string, () => void> = {
  'without a place': () => {
    window.pins[0]!.seen.place = () => null;
    window.pins[0]!.seen.chart!.redraw();
  },
  'with another symbol': () => window.chart.chart.update({ symbol: 'MSFT' }),
  'when it is taken back': () => window.pins[0]!.seen.remove(),
  'with its module': () => window.chart.chart.update({ modules: [] }),
};
for (const [when, end] of Object.entries(endings)) {
  test(`the one with the focus goes ${when}: the chart has the focus`, async ({ page }) => {
    await mountPinned(page, [{ value: 105, controls: true }, { value: 104 }]);
    await go(page).focus();
    await expect(go(page)).toBeFocused();
    await page.evaluate(end);
    await nextFrame(page);
    await expect(root(page)).toBeFocused();
  });
}

test('one that stays keeps the focus when others come and go around it', async ({ page }) => {
  await mountPinned(page, [{ value: 105, controls: true }]);
  await go(page).focus();
  await page.evaluate(() => {
    const [own] = window.pins;
    window.chart.chart.update({ modules: [window.harness.pinned(104), own!, window.harness.pinned(103)] });
    window.chart.chart.update({ modules: [own!, window.harness.pinned(102)] });
  });
  await nextFrame(page);
  await expect(go(page)).toBeFocused();
});

test('a page that changes the symbol when it hears of that focus: nothing of the old symbol is left', async ({
  page,
}) => {
  await mountPinned(page, [{ value: 105, controls: true }, { value: 104 }, { value: 40, own: true }]);
  for (const end of ['place', 'remove'] as const) {
    await go(page).focus();
    const visible = await page.evaluate(async (end) => {
      const { chart, feed } = window.chart;
      const root = document.querySelector('[aria-roledescription]')!;
      feed.pages = [new Promise(() => {})];
      root.addEventListener('focus', () => chart.update({ symbol: chart.state.symbol === 'MSFT' ? 'TSLA' : 'MSFT' }), {
        once: true,
      });
      const { seen } = window.pins[0]!;
      const { place } = seen;
      if (end === 'remove') {
        seen.remove();
      } else {
        seen.place = () => null;
        seen.chart!.redraw();
      }
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
      }
      seen.place = place;
      return window.pins.map(({ seen }) => seen.element!.isConnected && getComputedStyle(seen.element!).visibility);
    }, end);
    expect(visible, end).toEqual([end === 'remove' ? false : 'hidden', 'hidden', 'hidden']);
    expect(await colored(page, '#00ff00'), end).toBe(0);
    if (end === 'remove') {
      break;
    }
    // The next symbol, for the other way to end.
    await page.evaluate(() => {
      window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
      window.chart.chart.update({ symbol: 'NVDA' });
    });
    await expect.poll(async () => (await pin(page)).visible).toBe(true);
  }
  expect(await errors(page)).toEqual([]);
});

for (const gone of ['its module', 'the button']) {
  test(`a page that changes the symbol when a button of the legend gives the focus away with ${gone}`, async ({
    page,
  }) => {
    await mountPinned(page);
    const found = await page.evaluate(async (gone) => {
      const { chart, harness, pins } = window;
      const actions = [{ icon: 'remove' as const, label: 'Remove', run() {} }];
      const study = harness.study('SMA', { own: true, actions });
      chart.chart.update({ modules: [...pins, study] });
      await new Promise(requestAnimationFrame);
      chart.box.querySelector<HTMLElement>('[data-part=legend-action]')!.focus();
      chart.feed.pages = [new Promise(() => {})];
      const change = () => chart.chart.update({ symbol: 'MSFT' });
      chart.box.querySelector('[aria-roledescription]')!.addEventListener('focus', change, { once: true });
      if (gone === 'its module') {
        chart.chart.update({ modules: pins });
      } else {
        actions.pop();
        study.seen.chart!.redraw();
      }
      // After the frame that has just been asked for, and before the next one.
      await new Promise(requestAnimationFrame);
      const { visibility } = getComputedStyle(pins[0]!.seen.element!);
      return { symbol: chart.chart.state.symbol, painted: harness.painted(chart.canvas('base')), visibility };
    }, gone);
    expect(found).toEqual({ symbol: 'MSFT', painted: 0, visibility: 'hidden' });
  });
}

test('a page that takes another one away when it hears of that focus, and puts it into a place of its own', async ({
  page,
}) => {
  await mountPinned(page, [{ value: 105, controls: true }, { value: 104 }]);
  await go(page).focus();
  const parent = await page.evaluate(() => {
    const [own, other] = window.pins.map(({ seen }) => seen);
    const section = document.body.appendChild(document.createElement('section'));
    const take = () => {
      other!.remove();
      section.append(other!.element!);
    };
    document.querySelector('[aria-roledescription]')!.addEventListener('focus', take, { once: true });
    own!.remove();
    return other!.element!.parentElement?.tagName;
  });
  expect(parent).toBe('SECTION');
  await expect(root(page)).toBeFocused();
});

for (const when of ['update', 'draw']) {
  test(`one with the focus stays when its pane gets another layer in ${when}()`, async ({ page }) => {
    await mountPinned(page, []);
    const frames = await page.evaluate(async (when) => {
      const { chart, feed } = window.chart;
      const element = document.createElement('div');
      const button = element.appendChild(document.createElement('button'));
      let adds = false;
      const module: ChartModule = {
        name: 'test',
        attach({ addPane }) {
          const own = addPane({ range: { min: 0, max: 1 } });
          own.addElement(element, () => ({ x: 50, y: 20 }));
          const add = () => {
            if (adds) {
              own.addLayer({ draw() {} });
            }
            adds = false;
          };
          own.addLayer({ draw() {}, [when]: add });
        },
      };
      chart.update({ modules: [module] });
      await new Promise(requestAnimationFrame);
      button.focus();
      adds = true;
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      feed.emit({ ...last, close: last.close + 0.01 });
      const frames: unknown[] = [];
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
        frames.push([adds, getComputedStyle(element).visibility, document.activeElement === button]);
      }
      return frames;
    }, when);
    expect(frames).toEqual(Array(3).fill([false, 'visible', true]));
  });
}

test('an element that is added twice stands at the later place, and keeps the focus when others come', async ({
  page,
}) => {
  await mountPinned(page, [{ value: 105, controls: true }]);
  await page.evaluate(() => {
    const { chart, element } = window.pins[0]!.seen;
    Object.assign(window, { removeLater: chart!.main.addElement(element!, () => ({ x: 50, y: 60 })) });
  });
  await go(page).focus();
  await page.evaluate(() => window.chart.chart.update({ modules: [...window.pins, window.harness.pinned(103)] }));
  await nextFrame(page);
  await expect(go(page)).toBeFocused();
  expect(await pin(page)).toMatchObject({ left: 50, top: 60, visible: true });
  await page.evaluate(() => (window as unknown as { removeLater(): void }).removeLater());
  expect(Math.abs(await offBy(page, { value: 105 }))).toBeLessThan(1);
});
