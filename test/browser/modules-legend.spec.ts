import { expect, test, type Page } from '@playwright/test';
import { confirmLive, control, expectCandles, mount, nextFrame, open } from './chart-setup.ts';
import { at, drag, layout, move, shown } from './input-setup.ts';
import { errors, mountStudies, rows } from './modules-setup.ts';
import { toucher } from './touch.ts';

declare global {
  interface Window {
    pressed: string[]; // the actions that were run
  }
}

const button = (page: Page, name: string) => page.getByRole('button', { name });
const root = (page: Page) => page.locator('[role=group]');
const opacity = (page: Page, name: string) =>
  button(page, name).evaluate((each) => getComputedStyle(each.parentElement!).opacity);

/** A chart with a study per name, each with two buttons. In a pane of its own the row has them itself. */
async function mountButtons(page: Page, names = ['SMA'], own = true): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ names, own }) => {
      window.pressed = [];
      window.studies = names.map((name) =>
        window.harness.study(name, {
          own,
          actions: (['settings', 'remove'] as const).map((icon) => ({
            icon,
            label: `${icon} ${name}`,
            run: () => void window.pressed.push(`${icon} ${name}`),
          })),
        }),
      );
      window.chart = window.harness.mount({ chart: { modules: window.studies } });
    },
    { names, own },
  );
  await expectCandles(page);
  await nextFrame(page);
}

test('values of the bar under the crosshair, or of the last bar', async ({ page }) => {
  await mountStudies(page, [{ name: 'main' }, { name: 'own', options: { own: true } }]);
  await expectCandles(page);
  await nextFrame(page);
  const [hovered, last] = await page.evaluate(() => {
    const bars = window.harness.generateBars(120, { step: 86_400_000 });
    return [bars.at(-11)!.close, bars.at(-1)!.close];
  });
  const expected = (close: number) => [`main${close.toFixed(2)}`, `own${close.toFixed(4)}`];
  expect(await rows(page)).toEqual(expected(last!));
  // The last bar is centered 5.5 bars of 8 px before the price axis. In both panes, and not over the axes.
  const { width, panes } = await layout(page);
  for (const { top } of panes) {
    await control(page, 'setCrosshair', { x: width - 44 - 10 * 8, y: top + 50 });
    expect(await rows(page)).toEqual(expected(hovered!));
  }
  for (const point of [{ x: width + 5, y: 100 }, { x: 300, y: 480 }, null]) {
    await control(page, 'setCrosshair', point);
    expect(await rows(page)).toEqual(expected(last!));
  }
});

test('the rows lie in their pane, below the prices of the main one', async ({ page }) => {
  await mountStudies(page, [
    { name: 'a' },
    { name: 'b' },
    ...['c', 'd', 'e'].map((name) => ({ name, options: { own: true } })),
  ]);
  await expectCandles(page);
  // Narrow, but with room for two names in every font.
  for (const width of [800, 320]) {
    await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
    await nextFrame(page);
    const { panes } = await layout(page);
    const places = await page.evaluate(() => {
      const { top } = window.chart.canvas('base').getBoundingClientRect();
      const place = (part: Element) => {
        const box = part.getBoundingClientRect();
        return [box.top - top, box.bottom - top] as const;
      };
      const { box } = window.chart;
      const row = [...box.querySelectorAll('[data-part=legend-row]')].map(place);
      return { prices: place(box.querySelector('[data-part=legend]')!), row };
    });
    const [a, b, ...own] = places.row;
    expect(a![0]).toBeGreaterThanOrEqual(places.prices[1]);
    // In one line.
    expect(b).toEqual(a);
    expect(own).toHaveLength(3);
    own.forEach(([top, bottom], i) => {
      expect(top).toBeGreaterThanOrEqual(panes[i + 1]!.top);
      expect(bottom).toBeLessThanOrEqual(panes[i + 1]!.top + panes[i + 1]!.height);
    });
  }
});

test('rows of a low pane are cut and never lie over the next pane', async ({ page }) => {
  await mount(page, { height: 160, width: 320 });
  await expectCandles(page);
  await page.evaluate(() => {
    const { chart, harness } = window;
    const legend = harness.legendRows(() => ({ label: 'value', values: [{ text: '1', color: '#ffffff' }] }));
    const layers = Array.from({ length: 6 }, () => ({ draw() {}, legend }));
    harness.setPanes(chart.chart, [{ layers }, { layers }, { layers }]);
  });
  await nextFrame(page);
  const { panes } = await layout(page);
  const visible = await page.evaluate(
    (tops) => {
      const { top } = window.chart.canvas('base').getBoundingClientRect();
      const boxes = [
        ...new Set([...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.parentElement!)),
      ];
      // The main one is cut by an element around it.
      const cutAt = (box: Element | null): number =>
        !box || box === window.chart.box
          ? Infinity
          : Math.min(box.getBoundingClientRect().bottom, cutAt(box.parentElement));
      return boxes.map((box, i) => (i ? box.getBoundingClientRect().bottom : cutAt(box)) - top - (tops[i + 1] ?? 132));
    },
    panes.map((pane) => pane.top),
  );
  expect(visible).toHaveLength(3);
  for (const over of visible) {
    expect(over).toBeLessThanOrEqual(0);
  }
});

test('buttons: on hover and on focus, at least 24 x 24 px, named', async ({ page, browserName }) => {
  // By default Safari goes to buttons only with the Option key, on every page.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await mountButtons(page, ['SMA', 'EMA']);
  for (const name of ['settings SMA', 'remove SMA', 'settings EMA', 'remove EMA']) {
    await expect(button(page, name)).toHaveCount(1);
    const { width, height } = (await button(page, name).boundingBox())!;
    expect(Math.min(width, height)).toBeCloseTo(24);
    expect(await opacity(page, name)).toBe('0');
  }
  // Over the name of the row, not over a button.
  const box = (await page.getByText('SMA', { exact: true }).boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + 5);
  expect([await opacity(page, 'remove SMA'), await opacity(page, 'remove EMA')]).toEqual(['1', '0']);
  await move(page, 300, 300);
  expect(await opacity(page, 'remove SMA')).toBe('0');

  await root(page).focus();
  await page.keyboard.press(tab);
  await expect(button(page, 'settings SMA')).toBeFocused();
  expect([await opacity(page, 'settings SMA'), await opacity(page, 'settings EMA')]).toEqual(['1', '0']);
  const outline = (name: string) => button(page, name).evaluate((each) => getComputedStyle(each).outlineStyle);
  expect([await outline('settings SMA'), await outline('remove SMA')]).toEqual(['solid', 'none']);
  for (const name of ['remove SMA', 'settings EMA', 'remove EMA']) {
    await page.keyboard.press(tab);
    await expect(button(page, name)).toBeFocused();
  }
  expect(await opacity(page, 'settings SMA')).toBe('0');
});

test('a hidden button does not take the pointer, and neither does the text of a row', async ({ page }) => {
  await mountButtons(page);
  const row = (await page.locator('[data-part=legend-row]').boundingBox())!;
  const taken = await page.evaluate(({ x, y, width }) => {
    const parts = Array.from({ length: Math.floor(width) }, (_, i) => document.elementFromPoint(x + i, y + 12)!);
    return parts.filter((part) => part.tagName !== 'CANVAS').length;
  }, row);
  expect(taken).toBe(0);
  const before = await shown(page);
  await drag(page, [row.x - (await root(page).boundingBox())!.x + 5, 40], [300, 40]);
  expect((await shown(page)).rightOffset).toBeLessThan(before.rightOffset - 5);
});

test('a button works with the mouse, Enter and Space, never pans and never moves the crosshair', async ({ page }) => {
  await mountButtons(page);
  await move(page, 300, 200);
  const before = await shown(page);
  const { x, y } = (await button(page, 'remove SMA').boundingBox())!;
  const row = (await page.getByText('SMA', { exact: true }).boundingBox())!;
  await page.mouse.move(row.x + 3, row.y + 5);
  const entered = await shown(page);
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.move(x + 15, y + 15, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(x + 8, y + 8, { steps: 3 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.pressed)).toEqual(['remove SMA']);
  expect(await shown(page)).toEqual(entered);
  expect({ ...entered, crosshair: null }).toEqual({ ...before, crosshair: null });

  await button(page, 'settings SMA').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  // The keys of the chart belong to the chart.
  for (const key of ['ArrowLeft', '+', '-', 'End']) {
    await page.keyboard.press(key);
  }
  expect(await page.evaluate(() => window.pressed)).toEqual(['remove SMA', 'settings SMA', 'settings SMA']);
  await expect(button(page, 'settings SMA')).toBeFocused();
  expect(await shown(page)).toEqual(entered);
  expect(await errors(page)).toEqual([]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('buttons are always visible, and a tap runs one without a crosshair', async ({ page }) => {
    await mountButtons(page);
    expect(await opacity(page, 'settings SMA')).toBe('1');
    const before = await shown(page);
    await button(page, 'settings SMA').tap();
    expect(await page.evaluate(() => window.pressed)).toEqual(['settings SMA']);
    expect(await shown(page)).toEqual(before);
    expect(before.crosshair).toBeNull();
  });

  test('a finger that starts on a button does not pan', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'synthetic PointerEvents go to the canvas, not to the button');
    await mountButtons(page);
    const before = await shown(page);
    const { x, y } = (await button(page, 'settings SMA').boundingBox())!;
    const [left, top] = await at(page, 0, 0);
    const touch = await toucher(page, browserName);
    await touch('start', [0, x - left + 12, y - top + 12]);
    await touch('move', [0, x - left + 60, y - top + 14]);
    await touch('move', [0, x - left + 120, y - top + 14]);
    await touch('end', [0, x - left + 120, y - top + 14]);
    expect(await shown(page)).toEqual(before);
  });
});

test('a focused button keeps the focus over 50 ticks', async ({ page }) => {
  await mountButtons(page, ['SMA', 'EMA']);
  await confirmLive(page);
  await button(page, 'remove EMA').focus();
  const texts = await page.evaluate(async () => {
    const texts = new Set<string>();
    for (const { close } of window.harness.generateBars(50, { seed: 3 })) {
      window.chart.feed.emit({ time: Date.UTC(2026, 3, 30), open: close, high: close, low: close, close });
      await new Promise(requestAnimationFrame);
      texts.add(window.chart.box.querySelector('[data-part=legend-row]')!.textContent!);
      if (document.activeElement?.getAttribute('aria-label') !== 'remove EMA') {
        return 'lost';
      }
    }
    return texts.size;
  });
  expect(texts).toBeGreaterThan(20);
  // Also when another module comes before it, and goes again.
  for (const names of [['first', 'SMA', 'EMA'], ['EMA']]) {
    await page.evaluate((names) => {
      const { chart, harness, studies } = window;
      chart.chart.update({
        modules: names.map((name) => studies.find((each) => each.name === name) ?? harness.study(name)),
      });
    }, names);
    await nextFrame(page);
    expect((await rows(page)).map((row) => row!.replace(/\d.*/, ''))).toEqual(names);
    await expect(button(page, 'remove EMA')).toBeFocused();
  }
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.pressed)).toEqual(['remove EMA']);
});

test('the focus of a button that goes away stays in the chart', async ({ page }) => {
  await mountButtons(page, ['SMA', 'EMA']);
  await button(page, 'remove SMA').focus();
  await page.evaluate(() => window.chart.chart.update({ modules: [window.studies[1]!] }));
  await nextFrame(page);
  await expect(root(page)).toBeFocused();
  await expect(root(page)).toHaveAttribute('aria-label', /AAPL, 1D, \d/);
  // The same for a symbol change, which takes all rows at once.
  await button(page, 'remove EMA').focus();
  await page.evaluate(() => {
    window.chart.feed.info = { ...window.chart.feed.info, name: 'MSFT' };
    window.chart.feed.pages = [new Promise(() => {})];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(root(page)).toBeFocused();
  await expect(root(page)).toHaveAttribute('aria-label', 'MSFT, 1D');
  await expect(page.locator('[data-part=legend]')).toHaveText('MSFT · 1D');
});

test('the same indicator three times: a held Enter on Remove removes one of them', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { chart, harness } = window;
    window.studies = Array.from({ length: 3 }, () => {
      const run = () => {
        window.studies = window.studies.filter((each) => each !== study);
        chart.chart.update({ modules: window.studies });
      };
      const study = harness.study('SMA 20', { own: true, actions: [{ icon: 'remove', label: 'Remove SMA 20', run }] });
      return study;
    });
    chart.chart.update({ modules: window.studies });
  });
  await nextFrame(page);
  await button(page, 'Remove SMA 20').first().focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.down('Enter');
    await nextFrame(page);
  }
  await page.keyboard.up('Enter');
  expect(await page.evaluate(() => window.studies.length)).toBe(2);
  expect(await rows(page)).toHaveLength(2);
  await expect(root(page)).toBeFocused();
});

/** Shows a row with these actions, and then the same row of the same layer with others. */
async function changeActions(page: Page, first: ('settings' | 'remove')[], focused: string, then: typeof first) {
  await mount(page);
  await expectCandles(page);
  await page.evaluate((first) => {
    window.pressed = [];
    const { chart, harness } = window;
    const actions = first.map((icon) => ({ icon, label: icon, run: () => void window.pressed.push(icon) }));
    window.studies = [harness.study('SMA', { own: true, actions })];
    Object.assign(window, { actions });
    chart.chart.update({ modules: window.studies });
  }, first);
  await nextFrame(page);
  await button(page, focused).focus();
  await page.evaluate((then) => {
    const { actions } = window as unknown as { actions: { icon: string; label: string; run(): void }[] };
    actions.splice(0, 9, ...then.map((icon) => ({ icon, label: icon, run: () => void window.pressed.push(icon) })));
    window.studies[0]!.seen.chart!.redraw();
  }, then);
  await nextFrame(page);
}

test('a click on Remove leaves no focus ring behind', async ({ page }) => {
  await mountButtons(page, ['SMA', 'EMA']);
  await page.getByText('SMA', { exact: true }).hover({ position: { x: 3, y: 5 }, force: true });
  await button(page, 'remove SMA').click();
  await page.evaluate(() => window.chart.chart.update({ modules: [window.studies[1]!] }));
  await nextFrame(page);
  expect(await rows(page)).toHaveLength(1);
  await expect(page.locator('[data-part=focus-ring]')).toBeHidden();
});

test('a focused button that leaves a row that stays: the focus goes to the chart', async ({ page }) => {
  await changeActions(page, ['settings', 'remove'], 'remove', ['settings']);
  await expect(root(page)).toBeFocused();
  expect(await opacity(page, 'settings')).toBe('0');
});

test('a focused button never becomes another one', async ({ page }) => {
  await changeActions(page, ['settings', 'remove'], 'settings', ['remove']);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.pressed)).toEqual([]);
  await expect(root(page)).toBeFocused();
});

test('a focused button keeps the focus when another one comes before it', async ({ page }) => {
  await changeActions(page, ['remove'], 'remove', ['settings', 'remove']);
  await expect(button(page, 'remove')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.pressed)).toEqual(['remove']);
});

test('buttons that change places are visible only while one of them has the focus', async ({ page }) => {
  await changeActions(page, ['settings', 'remove'], 'remove', ['remove', 'settings']);
  const focused = await button(page, 'remove').evaluate((each) => document.activeElement === each);
  expect(await opacity(page, 'remove')).toBe(focused ? '1' : '0');
});

test('rows that do not fit are hidden, also from the Tab key, and a failed module is said first', async ({
  page,
  browserName,
}) => {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await mount(page, { width: 480, height: 200 });
  await expectCandles(page);
  await page.evaluate(() => {
    const { chart, harness } = window;
    const actions = [{ icon: 'remove' as const, label: 'Remove', run() {} }];
    const bad = harness.study('bad', {
      attach: () => {
        throw new Error('boom');
      },
    });
    // Others would be in one line.
    const studies = Array.from({ length: 8 }, (_, i) =>
      harness.study(`m${i}`, { layer: { legend: () => ({ label: `m${i}`, values: [], actions, always: true }) } }),
    );
    chart.chart.update({ modules: [...studies, bad] });
  });
  await nextFrame(page);
  /** The rows that can be seen, and how many of them reach below the plot. */
  const visible = () =>
    page.evaluate(() => {
      const { chart, box } = window.chart;
      const { layout } = (chart as unknown as { picture: { layout: { height: number } } }).picture;
      const bottom = box.getBoundingClientRect().top + layout.height;
      const seen = [...box.querySelectorAll('[data-part=legend-row]')].filter(
        (row) => getComputedStyle(row).visibility === 'visible',
      );
      return {
        rows: seen.map((row) => row.textContent),
        over: seen.filter((row) => row.getBoundingClientRect().bottom > bottom).length,
      };
    });
  const low = await visible();
  expect(low.rows[0]).toBe('bad: error');
  expect(low.rows.length).toBeGreaterThan(2);
  expect(low.rows.length).toBeLessThan(9);
  expect(low.over).toBe(0);
  await root(page).focus();
  let reached = 0;
  for (; reached < 12; reached++) {
    await page.keyboard.press(tab);
    if (!(await page.evaluate(() => document.activeElement?.closest('[data-part=legend-row]')))) {
      break;
    }
  }
  expect(reached).toBe(low.rows.length - 1);

  // The last button that can be reached is in a row that a lower chart has no place for.
  await button(page, 'Remove').last().focus();
  await page.evaluate(() => (window.chart.box.style.height = '110px'));
  await nextFrame(page);
  expect((await visible()).rows.length).toBeLessThan(low.rows.length);
  await expect(root(page)).toBeFocused();
  await page.evaluate(() => (window.chart.box.style.height = '500px'));
  await nextFrame(page);
  expect((await visible()).rows).toHaveLength(9);
});

test('a crosshair that moves on the same bar writes nothing into the page', async ({ page }) => {
  await mountButtons(page, ['SMA', 'EMA'], true);
  await page.evaluate(() => {
    const { chart, studies, harness } = window;
    chart.chart.update({
      modules: [
        ...studies,
        harness.study('main', { own: true, actions: [{ icon: 'remove', label: 'Remove', run() {} }] }),
      ],
    });
  });
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await page.evaluate(() => {
    const written: string[] = [];
    Object.assign(window, { written });
    new MutationObserver((records) => {
      for (const { type, attributeName, target } of records) {
        written.push(`${type} ${attributeName} ${target.nodeName}`);
      }
    }).observe(window.chart.box, { subtree: true, attributes: true, childList: true, characterData: true });
  });
  for (const y of [101, 120, 140]) {
    await control(page, 'setCrosshair', { x: 300, y });
  }
  expect(await page.evaluate(() => (window as unknown as { written: string[] }).written)).toEqual([]);
});

test('a button runs the action of the last frame, and its text and the colors in front of it follow the row', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness } = window;
    const frames = async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    let turn = 0;
    const ran: number[] = [];
    const row = () => {
      const now = turn;
      const run = () => void ran.push(now);
      const values = [
        ['1', '#ff0000'],
        ['2', 'no color'],
        ['3', '#0000ff'],
      ].slice(now, now + 2);
      return {
        label: 'row',
        always: true, // so the button is not in the list
        values: values.map(([text, color]) => ({ text: text!, color: color! })),
        actions: [{ icon: 'settings' as const, label: 'Settings', run }].slice(now === 2 ? 1 : 0),
      };
    };
    harness.setPanes(chart.chart, [{ layers: [{ draw() {}, legend: harness.legendRows(row) }] }]);
    const seen: unknown[] = [];
    const buttons = new Set<Element | null>();
    for (; turn < 3; turn++) {
      (chart.chart as unknown as { controls: { zoomBy(x: number, factor: number): void } }).controls.zoomBy(0, 1);
      await frames();
      const element = chart.box.querySelector('[data-part=legend-row]')!;
      const button = element.querySelector('button');
      button?.click();
      if (button) {
        buttons.add(button);
      }
      const values = [element.children[0]!, ...element.children[1]!.children].map((value) => [
        value.textContent,
        /rgb.*?\)/.exec(getComputedStyle(value).backgroundImage)?.[0],
      ]);
      seen.push([button?.getAttribute('aria-label') ?? null, ...values]);
    }
    return { seen, ran, buttons: buttons.size };
  });
  expect(seen).toEqual({
    seen: [
      // Only one value has a color that can be read: it stands in front of the name.
      ['Settings', ['row', 'rgb(255, 0, 0)'], ['1', undefined], ['2', undefined]],
      ['Settings', ['row', 'rgb(0, 0, 255)'], ['2', undefined], ['3', undefined]],
      [null, ['row', 'rgb(0, 0, 255)'], ['3', undefined]],
    ],
    ran: [0, 1],
    buttons: 1,
  });
});

test('a focused button that its row takes away and gives back is hidden again', async ({ page }) => {
  await mountButtons(page);
  await button(page, 'remove SMA').focus();
  expect(await opacity(page, 'remove SMA')).toBe('1');
  await page.evaluate(async () => {
    const { chart, harness } = window;
    const actions = [{ icon: 'remove' as const, label: 'remove SMA', run() {} }];
    const show = async (row: { actions?: typeof actions }) => {
      chart.chart.update({ modules: [harness.study('SMA', { ...row, own: true })] });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    };
    await show({});
    await show({ actions });
  });
  expect(await opacity(page, 'remove SMA')).toBe('0');
});

test('a press that leaves the button and comes back runs the action once', async ({ page }) => {
  await mountButtons(page);
  const row = (await page.locator('[data-part=legend-row]').boundingBox())!;
  await page.mouse.move(row.x + 3, row.y + 5);
  const { x, y } = (await button(page, 'remove SMA').boundingBox())!;
  await page.mouse.move(x + 12, y + 12);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 80, { steps: 3 });
  await page.mouse.move(x + 12, y + 12, { steps: 3 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.pressed)).toEqual(['remove SMA']);
});
