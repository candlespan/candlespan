// Elements of modules beside the chart, or below it where that is too narrow.
import { expect, test, type Page } from '@playwright/test';
import { expectCandles, nextFrame, open } from './chart-setup.ts';
import { move, shown } from './input-setup.ts';
import { errors, mountStudies, picture } from './modules-setup.ts';

const root = (page: Page) => page.locator('[role=group]');
const side = (page: Page) => page.locator('[data-part=side]');
const field = (page: Page, id: string) => page.locator(`#${id} input`);

declare global {
  interface Window {
    removals: Record<string, () => void>; // by the id of the element
    observed(): number; // how many elements all resize observers have
  }
}

async function mount(page: Page, width: number, height = 500, studies = 1): Promise<void> {
  await mountStudies(
    page,
    Array.from({ length: studies }, (_, i) => ({ name: `study ${i}` })),
    { width, height },
  );
  // As where scrollbars lie over the page. Where they take room: modules-side-scrollbars.spec.ts.
  await page.addStyleTag({ content: '[data-part=side] { scrollbar-width: none }' });
  await expectCandles(page);
  await nextFrame(page);
}

type Added = { place?: 'top' | 'side'; width?: number; height?: number; by?: number; focus?: boolean; below?: number };

/**
 * Adds a box with a field at its lower end, with `below` pixels under it, through the module window.studies[by].
 * `focus`: in the same task.
 */
async function add(page: Page, id: string, options: Added = {}) {
  await page.evaluate(
    ({ id, place = 'side', width = 300, height = 100, by = 0, focus, below = 0 }) => {
      const box = Object.assign(document.createElement('div'), { id });
      Object.assign(box.style, { display: 'flex', alignItems: 'end', width: `${width}px`, height: `${height}px` });
      box.append(document.createElement('input'));
      box.querySelector('input')!.style.marginBottom = `${below}px`;
      window.removals = { ...window.removals, [id]: window.studies[by]!.seen.chart!.addElement(place, box) };
      if (focus) {
        box.querySelector('input')!.focus();
      }
    },
    { id, ...options },
  );
  await nextFrame(page);
}

async function remove(page: Page, id: string): Promise<void> {
  await page.evaluate((id) => window.removals[id]!(), id);
  await nextFrame(page);
}

async function resize(page: Page, width: number): Promise<void> {
  await page.evaluate((width) => void (window.chart.box.style.width = `${width}px`), width);
  await nextFrame(page);
}

/** Left, top, width and height of each part, in the element of the page. */
const places = (page: Page) =>
  page.evaluate(() => {
    const { box } = window.chart;
    const outer = box.getBoundingClientRect();
    const place = (part: string) => {
      const { left, top, width, height } = box.querySelector(part)?.getBoundingClientRect() ?? {};
      return left === undefined ? null : [left - outer.left, top! - outer.top, width, height];
    };
    return { row: place('[data-part=top-row]'), chart: place('[role=group]'), side: place('[data-part=side]') };
  });

test('beside the chart: it gets narrower by the width of the element, and the candles are drawn for it', async ({
  page,
}) => {
  await mount(page, 600);
  const narrow = await picture(page);
  await mount(page, 900);
  expect(await picture(page)).not.toBe(narrow);
  await add(page, 'ticket');
  expect(await places(page)).toEqual({ row: null, chart: [0, 0, 600, 500], side: [600, 0, 300, 500] });
  expect(await picture(page)).toBe(narrow);
  expect(await errors(page)).toEqual([]);
});

test('below at 639 px, beside at 640 px', async ({ page }) => {
  await mount(page, 639);
  await add(page, 'ticket');
  const below = { row: null, chart: [0, 0, 639, 400], side: [0, 400, 639, 100] };
  expect(await places(page)).toEqual(below);
  await resize(page, 640);
  expect(await places(page)).toEqual({ row: null, chart: [0, 0, 340, 500], side: [340, 0, 300, 500] });
  await resize(page, 639);
  expect(await places(page)).toEqual(below);
  // Never more than half.
  await resize(page, 640);
  await add(page, 'wide', { width: 500 });
  expect(await places(page)).toEqual({ row: null, chart: [0, 0, 320, 500], side: [320, 0, 320, 500] });
});

test('below it takes at most 60%, and scrolls', async ({ page }) => {
  await mount(page, 390, 600);
  await add(page, 'ticket', { height: 900 });
  expect(await places(page)).toEqual({ row: null, chart: [0, 0, 390, 240], side: [0, 240, 390, 360] });
  const before = await shown(page);
  await side(page).hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => side(page).evaluate((each) => each.scrollTop)).toBe(200);
  expect(await shown(page)).toEqual(before);
  // The page does not go on where the side ends.
  await expect(side(page)).toHaveCSS('overscroll-behavior', 'contain');
});

test('a resize over the border keeps the focus and the text in its field', async ({ page }) => {
  await mount(page, 640);
  await add(page, 'ticket');
  await field(page, 'ticket').click();
  await page.keyboard.type('A');
  await field(page, 'ticket').evaluate((each) =>
    each.addEventListener('blur', () => each.setAttribute('data-left', '')),
  );
  for (const [width, letter, left] of [
    [639, 'B', 0],
    [640, 'C', 340],
  ] as const) {
    await resize(page, width);
    expect((await places(page)).side![0]).toBe(left);
    await page.keyboard.type(letter);
  }
  await expect(field(page, 'ticket')).toHaveValue('ABC');
  await expect(field(page, 'ticket')).not.toHaveAttribute('data-left');
});

test('a field that gets the focus in the task in which it comes: nothing scrolls away from it', async ({ page }) => {
  const scrolled = async () => [
    await page.evaluate(() => scrollY),
    await side(page).evaluate((each) => each.scrollTop),
  ];
  // Laid out below the chart at first, the side would scroll to the field.
  await mount(page, 900, 500);
  await add(page, 'ticket', { height: 700, below: 280, focus: true });
  await expect(field(page, 'ticket')).toBeFocused();
  expect(await scrolled()).toEqual([0, 0]);
  // And here the page, because this chart is higher than the window.
  await mount(page, 900, 1000);
  await add(page, 'ticket', { height: 300, focus: true });
  await expect(field(page, 'ticket')).toBeInViewport();
  expect(await scrolled()).toEqual([0, 0]);
  // Closed beside the chart, and opened below it: here the page has to scroll.
  await remove(page, 'ticket');
  await resize(page, 390);
  await add(page, 'ticket', { height: 300, focus: true });
  await expect(field(page, 'ticket')).toBeInViewport();
});

test('row and side together: the row goes over both', async ({ page }) => {
  await mount(page, 900);
  await add(page, 'ticket');
  await add(page, 'menu', { place: 'top', height: 28 });
  expect(await places(page)).toEqual({ row: [0, 0, 900, 48], chart: [0, 48, 600, 452], side: [600, 48, 300, 452] });
  await resize(page, 639);
  expect(await places(page)).toEqual({ row: [0, 0, 639, 48], chart: [0, 48, 639, 352], side: [0, 400, 639, 100] });
  await resize(page, 900);
  // A list that opens from the row lies above the side too, also above a head in it that stays in sight.
  const top = await page.evaluate(() => {
    Object.assign(document.querySelector<HTMLElement>('#ticket')!.style, { position: 'sticky', top: '0', zIndex: '2' });
    const list = Object.assign(document.createElement('div'), { id: 'list' });
    Object.assign(list.style, { position: 'absolute', top: '100%', right: '0', width: '200px', height: '200px' });
    document.querySelector('#menu')!.append(list);
    const { left, top } = window.chart.box.getBoundingClientRect();
    return document.elementFromPoint(left + 800, top + 100)!.id;
  });
  expect(top).toBe('list');
});

test('two elements at the side: the later one on top, and both can be reached', async ({ page }) => {
  await mount(page, 900, 500, 2);
  await add(page, 'editor', { by: 1, height: 700 });
  await field(page, 'editor').click();
  await page.keyboard.type('A');
  // Until then the browser has not brought the letter into sight, and it would do so after the other one has come.
  await nextFrame(page);
  expect(await side(page).evaluate((each) => each.scrollTop)).toBe(200);
  // Its module is the first one in the list, but what counts is when the element came.
  await add(page, 'ticket', { by: 0, height: 300 });
  const order = () => side(page).evaluate((each) => [each.scrollTop, ...[...each.children].map(({ id }) => id)]);
  expect(await order()).toEqual([0, 'ticket', 'editor']);
  await page.keyboard.type('B');
  await expect(field(page, 'editor')).toHaveValue('AB');
  for (const id of ['ticket', 'editor']) {
    await field(page, id).click();
    await expect(field(page, id)).toBeFocused();
  }
  // Another change of the modules moves nothing.
  const [scrolled] = await order();
  expect(scrolled).toBeGreaterThan(0);
  await page.evaluate(() => window.studies[1]!.seen.chart!.notice('News: not live'));
  expect(await order()).toEqual([scrolled, 'ticket', 'editor']);
  await remove(page, 'ticket');
  await add(page, 'ticket');
  expect(await order()).toEqual([0, 'ticket', 'editor']);
});

test('the last element goes: the page is as before', async ({ page }) => {
  await mount(page, 900);
  const look = async () => ({
    places: await places(page),
    picture: await picture(page),
    children: await page.evaluate(() => window.chart.box.children.length),
    style: await root(page).evaluate((each) => each.style.cssText),
  });
  const before = await look();
  await page.evaluate(() => {
    const chart = window.chart.box.querySelector('[role=group]')!;
    const moves = new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        if ([...addedNodes].includes(chart)) {
          window.active.add(records);
        }
      }
    });
    window.active = new Set();
    moves.observe(window.chart.box, { childList: true, subtree: true });
  });
  const moves = () => page.evaluate(() => window.active.size);
  await add(page, 'ticket');
  expect(await moves()).toBe(1);
  await add(page, 'menu', { place: 'top' });
  await resize(page, 600);
  await resize(page, 900);
  await remove(page, 'ticket');
  await expect(side(page)).toHaveCount(0);
  expect((await places(page)).chart![2]).toBe(900);
  await add(page, 'ticket');
  await remove(page, 'menu');
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  // It loses the focus and what drags it when it is moved.
  expect(await moves()).toBe(1);
  await remove(page, 'ticket');
  expect(await moves()).toBe(2);
  expect(await look()).toEqual(before);
});

test('the focus in an element that goes is given to the chart; a zoom and a drag are kept', async ({ page }) => {
  await mount(page, 900);
  await root(page).focus();
  await page.keyboard.press('+');
  const zoomed = await shown(page);
  await add(page, 'first');
  await expect(root(page)).toBeFocused();
  expect((await shown(page)).barWidth).toBe(zoomed.barWidth);

  await move(page, 200, 200);
  await page.mouse.down();
  await move(page, 240, 200, 4);
  await add(page, 'second', { width: 350 });
  expect((await places(page)).chart![2]).toBe(550);
  await move(page, 280, 200, 4);
  await page.mouse.up();
  const dragged = async () => {
    const { barWidth, rightOffset } = await shown(page);
    expect(barWidth).toBe(zoomed.barWidth);
    expect(rightOffset).toBeCloseTo(zoomed.rightOffset - 80 / barWidth, 5);
  };
  await dragged();

  await field(page, 'first').focus();
  await remove(page, 'second');
  await expect(field(page, 'first')).toBeFocused();
  await add(page, 'second');
  await field(page, 'second').focus();
  await remove(page, 'second');
  await expect(root(page)).toBeFocused();
  await field(page, 'first').focus();
  await remove(page, 'first');
  await expect(root(page)).toBeFocused();
  await dragged();
});

test('colors and lang follow theme and language', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    window.studies = [
      harness.study('test', { attach: (chart) => chart.addElement('side', document.createElement('input')) }),
    ];
    const modules = [harness.theme(harness.dark), harness.language(harness.pl), ...window.studies];
    window.chart = harness.mount({ bare: true, chart: { modules } });
  });
  const looks = () =>
    page.evaluate(() =>
      ['[role=group]', '[data-part=side]'].map((part) => {
        const element = document.querySelector<HTMLElement>(part)!;
        const style = getComputedStyle(element);
        const names = [
          'background-color',
          'color',
          'color-scheme',
          'font-family',
          'font-size',
          '--candlespan-popover',
          '--candlespan-radius',
        ];
        return [element.lang, ...names.map((name) => style.getPropertyValue(name))];
      }),
    );
  const [chart, beside] = await looks();
  expect(beside).toEqual(chart);
  expect(beside!.slice(0, 2)).toEqual(['pl', 'rgb(16, 17, 20)']);
  expect(beside).not.toContain('');
  await page.evaluate(() => {
    const { harness, chart, studies } = window;
    chart.chart.update({ modules: [harness.theme(harness.light), ...studies] });
  });
  const [after, besideAfter] = await looks();
  expect(besideAfter).toEqual(after);
  expect(besideAfter!.slice(0, 2)).toEqual(['en', 'rgb(255, 255, 255)']);
});

test('a page with a CSS reset, a flex container and direction: rtl', async ({ page }) => {
  await mount(page, 900);
  await add(page, 'ticket');
  await add(page, 'menu', { place: 'top', height: 28 });
  const look = async () => {
    const looks: unknown[] = [];
    for (const width of [900, 500]) {
      await resize(page, width);
      const style = await side(page).evaluate((each) => {
        const { direction, textAlign, textTransform, wordBreak, lineHeight, padding, position } =
          getComputedStyle(each);
        return { direction, textAlign, textTransform, wordBreak, lineHeight, padding, position };
      });
      looks.push(await places(page), style);
    }
    return looks;
  };
  const before = await look();
  await page.addStyleTag({
    content: `*, ::before { box-sizing: content-box; margin: 0; padding: 0; border: 0; text-align: right; direction: rtl }
      body { text-transform: uppercase; word-break: break-all }
      div { position: static; line-height: 3; float: left; padding: 5px } input { min-width: 0; height: 100% }`,
  });
  await page.evaluate(() => {
    Object.assign(window.chart.box.style, {
      padding: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    });
    // Only these two are not of the chart.
    for (const each of document.querySelectorAll<HTMLElement>('#ticket, #menu')) {
      Object.assign(each.style, { padding: '0' });
    }
  });
  expect(await look()).toEqual(before);
});

test('destroy leaves nothing, and the observer is off', async ({ page }) => {
  await page.addInitScript(() => {
    const active = new Map<ResizeObserver, Set<Element>>();
    window.observed = () => [...active.values()].reduce((sum, { size }) => sum + size, 0);
    window.ResizeObserver = class extends ResizeObserver {
      override observe(target: Element, options?: ResizeObserverOptions) {
        super.observe(target, options);
        active.set(this, (active.get(this) ?? new Set()).add(target));
      }
      override unobserve(target: Element) {
        super.unobserve(target);
        active.get(this)?.delete(target);
      }
      override disconnect() {
        super.disconnect();
        active.delete(this);
      }
    };
  });
  await mount(page, 900);
  const left = () => page.evaluate(() => [window.observed(), window.chart.box.children.length]);
  expect(await left()).toEqual([1, 1]);
  await add(page, 'menu', { place: 'top' });
  expect(await left()).toEqual([1, 1]);
  await add(page, 'ticket');
  expect(await left()).toEqual([2, 1]);
  await remove(page, 'ticket');
  expect(await left()).toEqual([1, 1]);
  await add(page, 'ticket');
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await left()).toEqual([0, 0]);

  // An element whose code destroys the chart when it enters the page or leaves it.
  const seen = await page.evaluate(() => {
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
    const { harness } = window;
    return (['enter', 'leave'] as const).flatMap((event) =>
      (['top', 'side'] as const).map((place) => {
        act.enter = act.leave = () => {};
        const attach = ({ addElement }: Parameters<ReturnType<typeof harness.study>['attach']>[0]) => {
          addElement(place, document.createElement('nosy-element'));
          addElement('side', document.createElement('input'));
        };
        const { box, chart, errors } = harness.mount();
        const change = (modules: ReturnType<typeof harness.study>[]) => chart.update({ modules });
        if (event === 'leave') {
          change([harness.study('test', { attach })]);
        }
        act[event] = () => chart.destroy();
        change(event === 'enter' ? [harness.study('test', { attach })] : []);
        return [window.observed(), box.children.length, errors.length];
      }),
    );
  });
  expect(seen).toEqual(Array(4).fill([0, 0, 0]));
});
