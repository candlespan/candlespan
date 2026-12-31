// Elements of modules that the chart moves with a value.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import { colored, control, mount, nextFrame, recordTexts } from './chart-setup.ts';
import { drag, layout, wheel } from './input-setup.ts';
import { picture } from './modules-setup.ts';
import { mountPinned, offBy, pin, type Pin } from './pinned-setup.ts';

const root = (page: Page) => page.locator('[aria-roledescription]');
const go = (page: Page) => page.getByRole('button', { name: 'Go' });

test('it stands at its value and follows a zoom, a drag of the axis and a resize', async ({ page }) => {
  const pins: Pin[] = [{ value: 105 }, { value: 40, own: true }];
  await mountPinned(page, pins);
  const { width } = await layout(page);
  const steps = {
    'at first': () => nextFrame(page),
    'after a zoom': () => wheel(page, 300, 100, 0, -300),
    'after a drag of the axis': () => drag(page, [width + 20, 100], [width + 20, 160]),
    'after a pan': () => drag(page, [300, 100], [300, 130]),
    'after a resize': () =>
      page.evaluate(() => void Object.assign(window.chart.box.style, { width: '600px', height: '340px' })),
  };
  const tops: number[] = [];
  for (const [when, step] of Object.entries(steps)) {
    await step();
    for (const [i, each] of pins.entries()) {
      expect(Math.abs(await offBy(page, each, i)), `${when}, ${each.value}`).toBeLessThan(1);
    }
    tops.push((await pin(page)).top);
  }
  // Every step but the zoom, which can leave the prices as they are, has moved it.
  expect(new Set(tops).size).toBeGreaterThanOrEqual(4);
});

test.describe('at 1.5 pixels per CSS pixel', () => {
  test.use({ deviceScaleFactor: 1.5 });

  test('it stands on whole pixels of the screen', async ({ page }) => {
    await mountPinned(page);
    for (const [x, y] of [
      [8.3, 100.4],
      [20.9, 57.123],
      [33, 201],
    ] as const) {
      await page.evaluate(([x, y]) => (window.pins[0]!.seen.place = () => ({ x, y })), [x, y] as const);
      await control(page, 'setCrosshair', { x: 300, y });
      const { left, top } = await pin(page);
      for (const [is, wanted] of [
        [left, x],
        [top, y],
      ] as const) {
        expect(Math.abs(is * 1.5 - Math.round(is * 1.5))).toBeLessThan(0.05);
        expect(Math.abs(is - wanted)).toBeLessThan(0.4);
      }
    }
  });
});

test('its size is the same while it is hidden, in the middle and at the right edge', async ({ page }) => {
  await mountPinned(page, [{ value: 105, controls: true }]);
  const sizes: (readonly [number, number])[] = [];
  for (const x of [null, 300, 780]) {
    await page.evaluate((x) => {
      window.pins[0]!.seen.place = () => (x === null ? null : { x, y: 100 });
      window.pins[0]!.seen.chart!.redraw();
    }, x);
    await nextFrame(page);
    const { width, height, visible } = await pin(page);
    expect(visible).toBe(x !== null);
    sizes.push([width, height]);
  }
  expect(sizes[0]![0]).toBeGreaterThan(100);
  expect(sizes[0]![1]).toBe(20);
  expect(sizes).toEqual(Array(3).fill(sizes[0]));
});

test('one that is added while the chart draws stands in the same frame, also in a pane below', async ({ page }) => {
  await mountPinned(page, []);
  const found = await page.evaluate(async () => {
    const { chart, harness } = window;
    const elements: HTMLElement[] = [];
    let draws = 0;
    const add = (pane: { addElement: (element: HTMLElement, place: () => { x: number; y: number }) => unknown }) => {
      const element = Object.assign(document.createElement('div'), { textContent: 'new' });
      elements.push(element);
      pane.addElement(element, () => ({ x: 50, y: 20 }));
    };
    const module = harness.study('test', {
      attach({ main, addPane }) {
        const own = addPane({ range: { min: 0, max: 1 } });
        own.addLayer({
          draw() {
            if (++draws === 1) {
              for (const pane of [main, own]) {
                add(pane);
              }
            }
          },
        });
      },
    });
    chart.chart.update({ modules: [module] });
    // After the frame that has just been asked for, and before the next one.
    await new Promise(requestAnimationFrame);
    const { panes } = (chart.chart as unknown as { picture: { layout: { panes: { top: number }[] } } }).picture.layout;
    const { top } = chart.canvas('base').getBoundingClientRect();
    return {
      draws,
      tops: elements.map((each) => each.getBoundingClientRect().top - top),
      wanted: panes.map((pane) => pane.top + 20),
    };
  });
  // Twice where the prices have to leave the legend another room than before, and still in one frame.
  expect(found.draws).toBeLessThanOrEqual(2);
  expect(found.wanted).toHaveLength(2);
  expect(found.tops).toEqual(found.wanted);
});

test('another symbol hides it before update() has returned, and it comes back with the new one', async ({ page }) => {
  await mountPinned(page);
  expect((await pin(page)).visible).toBe(true);
  const during = await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
    const element = window.pins[0]!.seen.element!;
    return { visibility: getComputedStyle(element).visibility, right: element.getBoundingClientRect().right };
  });
  expect(during.visibility).toBe('hidden');
  expect(during.right).toBeLessThan(0);
  await expect.poll(async () => (await pin(page)).visible).toBe(true);
});

test('without bars it is hidden and not asked, also after a load that finds none', async ({ page }) => {
  await mountPinned(page, [{ value: 105 }], { pages: [[]] });
  expect((await pin(page)).visible).toBe(false);
  expect(await page.evaluate(() => window.pins[0]!.seen.places)).toEqual([]);
});

test('a place without two numbers hides it', async ({ page }) => {
  await mountPinned(page);
  const seen = await page.evaluate(async () => {
    const { seen } = window.pins[0]!;
    const wrong: unknown[] = [NaN, Infinity, null, undefined, '', '100', false];
    const places = wrong.flatMap((each) => [
      { x: 8, y: each },
      { x: each, y: 100 },
    ]);
    const seenAt: unknown[] = [];
    for (const place of [...places, { x: 8, y: 100 }]) {
      seen.place = () => place as { x: number; y: number };
      seen.chart!.redraw();
      await new Promise(requestAnimationFrame);
      if (getComputedStyle(seen.element!).visibility === 'visible') {
        seenAt.push(place);
      }
    }
    return seenAt;
  });
  expect(seen).toEqual([{ x: 8, y: 100 }]);
});

test('a frame that fails hides it, and the next good one shows it again', async ({ page }) => {
  await mountPinned(page);
  await page.evaluate(() => {
    const format = () => {
      throw new Error('boom');
    };
    window.chart.chart.update({ priceAxis: { format } });
  });
  await nextFrame(page);
  expect((await pin(page)).visible).toBe(false);
  await page.evaluate(() => window.chart.chart.update({ priceAxis: undefined }));
  await nextFrame(page);
  expect((await pin(page)).visible).toBe(true);
});

test('a chart without a size hides it, and a chart that gets one shows it', async ({ page }) => {
  await mountPinned(page);
  const display = async (value: string) => {
    await page.evaluate((value) => void (window.chart.box.style.display = value), value);
    await nextFrame(page);
    return (await pin(page)).visible;
  };
  expect(await display('none')).toBe(false);
  expect(await display('')).toBe(true);
});

test('a frame without the modules has no elements either', async ({ page }) => {
  await mountPinned(page);
  await page.evaluate(() => {
    const failing = () =>
      window.harness.study('bad', {
        layer: {
          draw: () => {
            throw new Error('boom');
          },
        },
      });
    const again = () => window.chart.chart.update({ modules: [...window.pins, failing()] });
    window.chart.chart.update({ onError: again });
    again();
  });
  await nextFrame(page);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
  expect((await pin(page)).visible).toBe(false);
  await page.evaluate(() => window.chart.chart.update({ onError: undefined, modules: window.pins }));
  await nextFrame(page);
  expect((await pin(page)).visible).toBe(true);
});

test('a child with visibility: visible is not seen either', async ({ page }) => {
  await mountPinned(page);
  const right = await page.evaluate(async () => {
    const { seen } = window.pins[0]!;
    const child = seen.element!.appendChild(document.createElement('span'));
    child.textContent = 'child';
    child.style.visibility = 'visible';
    seen.place = () => null;
    seen.chart!.redraw();
    await new Promise(requestAnimationFrame);
    return child.getBoundingClientRect().right;
  });
  expect(right).toBeLessThan(0);
});

test('it can be measured before it was ever shown', async ({ page }) => {
  await mountPinned(page, []);
  const width = await page.evaluate(async () => {
    const pin = window.harness.pinned(105);
    let width: number | undefined;
    pin.seen.place = () => {
      width ??= pin.seen.element!.offsetWidth;
      return null;
    };
    window.chart.chart.update({ modules: [pin] });
    await new Promise(requestAnimationFrame);
    return width;
  });
  expect(width).toBeGreaterThan(20);
});

test('place is asked again when only the crosshair moves, and the layers are not', async ({ page }) => {
  await recordTexts(page);
  await mountPinned(page, [{ value: 105 }, { value: 40, own: true }]);
  await page.evaluate(() => {
    window.studies = [window.harness.study()];
    window.chart.chart.update({ modules: [...window.pins, ...window.studies] });
  });
  await nextFrame(page);
  const { panes } = await layout(page);
  const draws = await page.evaluate(() => window.studies[0]!.seen.draws);
  const seen = () => page.evaluate(() => window.pins.map((pin) => pin.seen.places.at(-1)));
  await control(page, 'setCrosshair', { x: 300, y: 123.4 });
  const [main, own] = await seen();
  expect(own).toBeNull();
  expect(main!.y).toBeCloseTo(123.4, 6);
  // As on the axis, on a tick and without a float error: a module can send it as the price of an order.
  const text = main!.value.toFixed(2);
  const values: number[] = [];
  for (let y = 100; y < 130; y++) {
    await control(page, 'setCrosshair', { x: 300, y });
    values.push((await seen())[0]!.value);
  }
  expect(values.map(String).filter((value) => !/^\d+(\.\d\d?)?$/.test(value))).toEqual([]);
  await control(page, 'setCrosshair', { x: 300, y: 123.4 });
  const texts = () =>
    page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.slice(-2).map(({ text }) => text));
  expect(await texts()).toContain(text);

  await control(page, 'setCrosshair', { x: 300, y: panes[1]!.top + 30 });
  const [other, below] = await seen();
  expect(other).toBeNull();
  expect(below!.y).toBeCloseTo(30, 6);
  expect(below!.value).toBeCloseTo(100 - (30 / panes[1]!.height) * 100, 6);
  expect(await page.evaluate(() => window.studies[0]!.seen.draws)).toBe(draws);
});

test('no crosshair for it over an axis, outside of the chart and with crosshair: false', async ({ page }) => {
  await mountPinned(page);
  const seen = () => page.evaluate(() => window.pins[0]!.seen.places.at(-1));
  const { width, height } = await layout(page);
  for (const point of [{ x: width + 5, y: 100 }, { x: 300, y: height + 5 }, null]) {
    await control(page, 'setCrosshair', { x: 300, y: 100 });
    expect(await seen()).not.toBeNull();
    await control(page, 'setCrosshair', point);
    expect(await seen()).toBeNull();
  }
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await page.evaluate(() => window.chart.chart.update({ crosshair: false }));
  await nextFrame(page);
  expect(await seen()).toBeNull();
});

test('Tab to a button that is cut off at the edge does not scroll the chart', async ({ page, browserName }) => {
  await mountPinned(page, [{ value: 105, controls: true }]);
  await page.evaluate(() => (window.pins[0]!.seen.place = () => ({ x: 780, y: 490 })));
  await control(page, 'setCrosshair', null);
  const before = await picture(page);
  await root(page).focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(go(page)).toBeFocused();
  await nextFrame(page);
  expect(await root(page).evaluate(({ scrollTop, scrollLeft }) => [scrollTop, scrollLeft])).toEqual([0, 0]);
  expect(await picture(page)).toBe(before);
});

test('the later one is on top, unless the zIndex of the module says something else', async ({ page }) => {
  await mountPinned(page, [{ value: 105 }, { value: 104 }, { value: 103 }]);
  const top = async (...zIndexes: string[]) => {
    await page.evaluate((zIndexes) => {
      window.pins.forEach(({ seen }, i) => {
        seen.element!.style.zIndex = zIndexes[i] ?? '';
        seen.place = () => ({ x: 100, y: 100 });
      });
      window.pins[0]!.seen.chart!.redraw();
    }, zIndexes);
    await nextFrame(page);
    return page.evaluate(() => {
      const { left, top } = window.chart.canvas('base').getBoundingClientRect();
      const found = document.elementFromPoint(left + 110, top + 110);
      return window.pins.findIndex(({ seen }) => seen.element === found);
    });
  };
  expect(await top()).toBe(2);
  expect(await top('', '1')).toBe(1);
  expect(await top('2', '1')).toBe(0);
});

test('the legend, its buttons and Retry lie above it', async ({ page }) => {
  await mountPinned(page);
  const found = await page.evaluate(async () => {
    const { chart, box, canvas } = window.chart;
    const cover = window.pins[0]!;
    Object.assign(cover.seen.element!.style, { width: '800px', height: '500px', zIndex: '99' });
    cover.seen.place = () => ({ x: 0, y: 0 });
    const study = window.harness.study('SMA', { own: true, actions: [{ icon: 'remove', label: 'Remove', run() {} }] });
    chart.update({ modules: [cover, study] });
    await new Promise(requestAnimationFrame);
    const part = (name: string) => box.querySelector<HTMLElement>(`[data-part=${name}]`)!;
    const retry = part('message').querySelector('button')!;
    retry.style.display = 'flex';
    part('message').style.clipPath = ''; // empty, it shows nothing
    // The legend lets the pointer through, and so elementFromPoint would not see it.
    for (const each of box.querySelectorAll<HTMLElement>('[data-part=legend], [data-part=legend-row] *')) {
      each.style.pointerEvents = 'auto';
    }
    const above = [part('legend'), part('legend-action'), retry].map((each) => {
      const { left, top, width, height } = each.getBoundingClientRect();
      return each.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
    const origin = canvas('base').getBoundingClientRect();
    return { above, elsewhere: document.elementFromPoint(origin.left + 400, origin.top + 100) === cover.seen.element };
  });
  expect(found).toEqual({ above: [true, true, true], elsewhere: true });
});

test('legendHeight says how far down the legend goes, also after the chart got another width', async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 700 });
  await mountPinned(page, [], { width: 1280, bars: 300 });
  await page.evaluate(() => {
    const { indicators, sma, ema, macd, pinned } = window.harness;
    window.pins = [pinned(105), pinned(40, { own: true })];
    const three = indicators({ available: [sma, ema, macd], initial: [{ id: 'sma' }, { id: 'ema' }, { id: 'macd' }] });
    window.chart.chart.update({ modules: [three, ...window.pins] });
  });
  const seen = async (width: number) => {
    await page.evaluate((width) => void (window.chart.box.style.width = `${width}px`), width);
    await nextFrame(page);
    return page.evaluate(() => {
      const { box, canvas } = window.chart;
      const { top } = canvas('base').getBoundingClientRect();
      const bottoms = [...box.querySelectorAll('[data-part=legend], [data-part=legend-line], [data-part=legend-row]')]
        .filter((each) => !each.textContent!.startsWith('MACD'))
        .map((each) => each.getBoundingClientRect().bottom - top);
      return { lowest: Math.max(...bottoms), heights: window.pins.map((pin) => pin.seen.legendHeight) };
    });
  };
  const lowest: number[] = [];
  for (const width of [1280, 390, 260, 1280]) {
    const found = await seen(width);
    lowest.push(found.lowest);
    expect(Math.abs(found.heights[0]! - found.lowest), `${width}`).toBeLessThanOrEqual(1);
    expect(found.heights[1]).toBe(0);
  }
  expect(lowest[0]).toBe(50);
  // Only a narrow one breaks the first line.
  expect(lowest[2]).toBeGreaterThan(lowest[0]!);

  await page.evaluate(() => window.chart.chart.update({ legend: false }));
  expect((await seen(390)).heights).toEqual([0, 0]);
});

test('legendHeight of a pane with a row of its own, from the top of that pane', async ({ page }) => {
  await mountPinned(page, []);
  const found = await page.evaluate(async () => {
    const { chart, box, canvas } = window.chart;
    let height = NaN;
    const layer = { draw: (_: unknown, frame: { legendHeight: number }) => void (height = frame.legendHeight) };
    chart.update({ modules: [window.harness.study('own', { own: true, layer })] });
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    const { panes } = (chart as unknown as { picture: { layout: { panes: { top: number }[] } } }).picture.layout;
    const row = box.querySelector('[data-part=legend-row]')!.getBoundingClientRect();
    return { height, bottom: row.bottom - canvas('base').getBoundingClientRect().top - panes[1]!.top };
  });
  expect(found.bottom).toBeGreaterThan(15);
  expect(Math.abs(found.height - found.bottom)).toBeLessThanOrEqual(1);
});

test('a frame of a pane that is gone does not make the chart draw again and again', async ({ page }) => {
  await mountPinned(page, []);
  const draws = await page.evaluate(async () => {
    let old: { readonly legendHeight: number } | undefined;
    let draws = 0;
    let remove = () => {};
    const attach: ChartModule['attach'] = ({ main, addPane }) => {
      const own = addPane({ range: { min: 0, max: 1 } });
      own.addLayer({ draw: (_, frame) => void (old = frame) });
      main.addLayer({ draw: () => void (draws += 1 + 0 * (old?.legendHeight ?? 0)) });
      ({ remove } = own);
    };
    window.chart.chart.update({ modules: [{ name: 'test', attach }] });
    await new Promise(requestAnimationFrame);
    remove();
    draws = 0;
    for (let i = 0; i < 5; i++) {
      await new Promise(requestAnimationFrame);
    }
    return { draws, height: old!.legendHeight };
  });
  // A second time if the higher pane needs less room for the legend.
  expect(draws.draws).toBeLessThanOrEqual(2);
  expect(draws.height).toBe(0);
});

test('after the last one goes the page is as before', async ({ page }) => {
  await mount(page);
  await nextFrame(page);
  const parts = () => root(page).evaluate((each) => [...each.children].map((child) => child.outerHTML));
  const before = await parts();
  await page.evaluate(() => {
    window.pins = [window.harness.pinned(105), window.harness.pinned(104)];
    window.chart.chart.update({ modules: window.pins });
  });
  await nextFrame(page);
  expect(await parts()).toHaveLength(before.length + 1);
  await page.evaluate(() => window.pins[0]!.seen.remove());
  expect(await parts()).toHaveLength(before.length + 1);
  await page.evaluate(() => window.pins[1]!.seen.remove());
  await nextFrame(page);
  expect(await parts()).toEqual(before);
});

test('the rules of the page do not move it', async ({ page }) => {
  await mountPinned(page);
  await page.evaluate(() =>
    Object.assign(window.pins[0]!.seen.element!.style, { margin: '0', border: '0', transform: 'none' }),
  );
  for (const rule of [
    'div { margin: 7px; padding: 5px; border: 3px solid; transform: translate(4px, 4px); box-sizing: content-box }',
    'div { display: flex; align-items: center; justify-content: center }',
    'div { display: grid; place-items: center }',
    "div::before { content: ''; display: block; height: 20px }",
    'body { text-indent: 40px }',
  ]) {
    const style = await page.addStyleTag({ content: rule });
    expect(Math.abs(await offBy(page, { value: 105 })), rule).toBeLessThan(1);
    expect((await pin(page)).left, rule).toBeCloseTo(8, 1);
    await style.evaluate((each: HTMLElement) => each.remove());
  }
});
