// Elements of modules above the chart.
import { expect, test, type Page } from '@playwright/test';
import { expectCandles, mount, nextFrame, open } from './chart-setup.ts';
import { shown } from './input-setup.ts';
import { errors, picture, rows } from './modules-setup.ts';

const row = (page: Page) => page.locator('[data-part=top-row]');
const root = (page: Page) => page.locator('[role=group]');

/** Adds an input with this id through a module, in front of the other modules. */
const addInput = (page: Page, id = 'field') =>
  page.evaluate((id) => {
    const element = Object.assign(document.createElement('input'), { id });
    window.studies = [window.harness.study(id, { element }), ...(window.studies ?? [])];
    window.chart.chart.update({ modules: window.studies });
  }, id);

const heights = (page: Page) =>
  page.evaluate(() => {
    const height = (part: Element | null) => part?.getBoundingClientRect().height ?? 0;
    const { box, canvas } = window.chart;
    return { box: height(box), row: height(box.querySelector('[data-part=top-row]')), chart: height(canvas('base')) };
  });

test('typing arrows, + and - in an element of the row does not move the chart', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await addInput(page);
  await nextFrame(page);
  const before = await shown(page);
  await page.locator('#field').click();
  for (const key of ['a', '+', '-', '=', 'ArrowLeft', 'ArrowRight', 'End', 'Escape']) {
    await page.keyboard.press(key);
  }
  await expect(page.locator('#field')).toHaveValue('a+-=');
  await expect(page.locator('#field')).toBeFocused();
  // A drag over the row is one over the text of the field.
  const box = (await page.locator('#field').boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 8, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, 50);
  expect(await shown(page)).toEqual(before);
});

test('the chart is lower by the height of the row, and gets it back', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await nextFrame(page);
  const before = await picture(page);
  await addInput(page);
  await nextFrame(page);
  const { box, row, chart } = await heights(page);
  expect(box).toBe(500);
  expect(row).toBeGreaterThan(20);
  expect(chart).toBe(500 - row);
  expect(await page.evaluate(() => window.chart.canvas('base').height / devicePixelRatio)).toBe(chart);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await nextFrame(page);
  expect(await heights(page)).toEqual({ box: 500, row: 0, chart: 500 });
  expect(await picture(page)).toBe(before);
  expect(await page.evaluate(() => window.chart.box.children.length)).toBe(1);
});

test('a row that comes and goes keeps the focus and the zoom of the chart', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await root(page).focus();
  await page.keyboard.press('+');
  const { barWidth } = await shown(page);
  await addInput(page);
  await nextFrame(page);
  await expect(root(page)).toBeFocused();
  await expect(page.locator('[data-part=focus-ring]')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(root(page)).toBeFocused();
  const after = await shown(page);
  expect(after.barWidth).toBe(barWidth);
  expect(after.rightOffset).toBeLessThan(0);
});

test('a mouse user gets no focus marks when the row comes and goes', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const comeAndGo = async (left: () => Promise<void>) => {
    await addInput(page);
    await nextFrame(page);
    await left();
    await page.evaluate(() => {
      window.studies = window.studies.slice(1);
      window.chart.chart.update({ modules: window.studies });
    });
    await nextFrame(page);
    await left();
  };
  await page.locator('canvas[data-layer=overlay]').click({ position: { x: 300, y: 200 } });
  await comeAndGo(async () => {
    await expect(root(page)).toBeFocused();
    await expect(page.locator('[data-part=focus-ring]')).toBeHidden();
  });

  await page.evaluate(() => {
    window.studies = [
      window.harness.study('SMA', { own: true, actions: [{ icon: 'settings', label: 'Settings', run() {} }] }),
    ];
    window.chart.chart.update({ modules: window.studies });
  });
  await nextFrame(page);
  const settings = page.getByRole('button', { name: 'Settings' });
  // The text lets the pointer through to the chart.
  await page.locator('[data-part=legend-row]').hover({ position: { x: 3, y: 5 }, force: true });
  await settings.click();
  await comeAndGo(async () => {
    expect(await settings.evaluate((each) => getComputedStyle(each).outlineStyle)).toBe('none');
  });
});

test('elements stand in the order of the modules, and one that is typed into keeps the focus', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await addInput(page, 'second');
  await page.locator('#second').focus();
  await page.keyboard.type('AB');
  await addInput(page, 'first');
  await nextFrame(page);
  await page.keyboard.type('C');
  await expect(page.locator('#second')).toHaveValue('ABC');
  expect(await row(page).evaluate((each) => [...each.children].map(({ id }) => id))).toEqual(['first', 'second']);
});

for (const [name, style] of [
  ['direction: rtl', { direction: 'rtl' }],
  ['a flex container', { display: 'flex', alignItems: 'center', justifyContent: 'center' }],
  ['a flex column', { display: 'flex', flexDirection: 'column' }],
  ['a grid', { display: 'grid', placeItems: 'center' }],
] as const) {
  test(`${name} and a CSS reset on the page leave the row usable`, async ({ page }) => {
    await mount(page);
    await expectCandles(page);
    await page.addStyleTag({
      content: `*, ::before { box-sizing: content-box; margin: 0; padding: 0; border: 0; text-align: right }
        div { position: static; line-height: 3; float: left } button { all: unset } button, input { min-width: 0; height: 100% }
        svg { fill: red; stroke: none; width: 100%; height: auto } :focus-visible { outline: none }`,
    });
    await page.evaluate((style) => {
      Object.assign(window.chart.box.style, style);
      const { harness, chart } = window;
      const actions = [{ icon: 'settings' as const, label: 'Settings', run() {} }];
      const button = Object.assign(document.createElement('button'), { textContent: 'Indicators', id: 'menu' });
      window.studies = [harness.study('SMA', { own: true, element: button, actions })];
      chart.chart.update({ modules: window.studies });
    }, style);
    await nextFrame(page);
    const { box, row: height, chart } = await heights(page);
    expect([box, chart]).toEqual([500, 500 - height]);
    expect(height).toBeGreaterThan(20);
    const place = async (selector: string) => {
      const { x, y, width, height } = (await page.locator(selector).boundingBox())!;
      return { left: x, top: y, right: x + width, bottom: y + height, width, height };
    };
    const [outer, above, below, menu] = [
      await page.evaluate(() => window.chart.box.getBoundingClientRect().toJSON()),
      await place('[data-part=top-row]'),
      await place('canvas[data-layer=base]'),
      await place('#menu'),
    ];
    expect([above.left, above.top, above.width]).toEqual([outer.left, outer.top, outer.width]);
    expect([below.left, below.top, below.width]).toEqual([outer.left, above.bottom, outer.width]);
    // On the left, as everything in a chart.
    expect(menu.left - above.left).toBeLessThan(20);
    const settings = page.getByRole('button', { name: 'Settings' });
    await settings.focus();
    const button = (await settings.boundingBox())!;
    expect([button.width, button.height].map(Math.round)).toEqual([24, 24]);
    expect(await settings.evaluate((each) => getComputedStyle(each).outlineStyle)).toBe('solid');
    const icon = settings.locator('svg');
    expect(await icon.evaluate((each) => [getComputedStyle(each).fill, each.getBoundingClientRect().width])).toEqual([
      'none',
      16,
    ]);
    await page.locator('#menu').click();
  });
}

test('a list that opens from the row lies above the chart, and not above the page', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const top = await page.evaluate(async () => {
    const { chart, harness } = window;
    const element = document.createElement('div');
    const list = element.appendChild(Object.assign(document.createElement('div'), { id: 'list' }));
    element.style.position = 'relative';
    Object.assign(list.style, { position: 'absolute', top: '100%', left: '0', width: '200px', height: '200px' });
    chart.chart.update({ modules: [harness.study('menu', { element })] });
    await new Promise(requestAnimationFrame);
    const { left, bottom } = element.getBoundingClientRect();
    const at = () => document.elementFromPoint(left + 50, bottom + 100)!.id;
    const seen = [at()];
    const dialog = Object.assign(document.createElement('div'), { id: 'dialog' });
    Object.assign(dialog.style, { position: 'fixed', inset: '0' });
    document.body.append(dialog);
    return [...seen, at()];
  });
  expect(top).toEqual(['list', 'dialog']);
});

test('an element whose code changes the modules while it enters or leaves the page: the newest list wins', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { harness } = window;
    const frames = async () => {
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    const act = { enter() {}, leave() {} };
    customElements.define(
      'nosy-element',
      class extends HTMLElement {
        connectedCallback() {
          act.enter();
        }
        disconnectedCallback() {
          act.leave();
        }
      },
    );
    const module = (id: string, tag = 'input') =>
      harness.study(id, { element: Object.assign(document.createElement(tag), { id }) });
    const ids = (box: Element) => [...(box.querySelector('[data-part=top-row]')?.children ?? [])].map(({ id }) => id);
    const run = async (event: 'enter' | 'leave', call: (chart: ReturnType<typeof harness.mount>) => void) => {
      const nosy = module('nosy', 'nosy-element');
      const mounted = harness.mount({ chart: { modules: event === 'leave' ? [module('old'), nosy] : [] } });
      act[event] = () => {
        act[event] = () => {};
        call(mounted);
      };
      mounted.chart.update({ modules: event === 'enter' ? [module('a'), nosy, module('b')] : [module('a')] });
      const now = ids(mounted.box);
      await frames();
      return [now, ids(mounted.box), mounted.box.children.length, mounted.errors.map(String)];
    };
    const seen: Record<string, unknown> = {};
    for (const event of ['enter', 'leave'] as const) {
      seen[`${event}: other`] = await run(event, ({ chart }) => chart.update({ modules: [module('new')] }));
      seen[`${event}: none`] = await run(event, ({ chart }) => chart.update({ modules: [] }));
      seen[`${event}: destroy`] = await run(event, ({ chart }) => chart.destroy());
    }
    return seen;
  });
  for (const event of ['enter', 'leave']) {
    expect(result[`${event}: other`]).toEqual([['new'], ['new'], 1, []]);
    expect(result[`${event}: none`]).toEqual([[], [], 1, []]);
    expect(result[`${event}: destroy`]).toEqual([[], [], 0, []]);
  }
});

test('a page that destroys the chart when it loses the focus can add and remove the row', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(() => {
    const { harness } = window;
    const run = (from: number, to: number) => {
      const inputs = [document.createElement('input')];
      const modules = (count: number) => inputs.slice(0, count).map((element) => harness.study('field', { element }));
      const { box, chart, errors } = harness.mount({ chart: { modules: modules(from) } });
      const root = box.querySelector<HTMLElement>('[role=group]')!;
      root.focus();
      for (const event of ['focusout', 'focusin']) {
        box.addEventListener(event, () => chart.destroy());
      }
      chart.update({ modules: modules(to) });
      // Not every browser says that a focused element is moved. All of them say that it has the focus again.
      return {
        children: box.children.length,
        focused: root.contains(document.activeElement),
        errors: errors.map(String),
      };
    };
    return [run(0, 1), run(1, 0)];
  });
  const gone = { children: 0, focused: false, errors: [] };
  expect(seen).toEqual([gone, gone]);
});

test('at 320 px the row wraps, and the chart keeps the rest', async ({ page }) => {
  await mount(page, { width: 320, height: 300 });
  await expectCandles(page);
  await page.evaluate(() => {
    const element = (width: number) => {
      const child = document.createElement('div');
      Object.assign(child.style, { width: `${width}px`, height: '24px' });
      return child;
    };
    const { chart, harness } = window;
    chart.chart.update({ modules: [200, 180].map((width) => harness.study(`${width}`, { element: element(width) })) });
  });
  await nextFrame(page);
  const { row, chart } = await heights(page);
  expect(row).toBeGreaterThan(48);
  expect(row + chart).toBe(300);
  expect(await rows(page)).toHaveLength(2);
  expect(await errors(page)).toEqual([]);
});
