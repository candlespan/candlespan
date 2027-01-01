// The look as a module. Its screenshots are those of the look without modules, in chart.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import type { ModuleEntry } from '../../src/module-types.ts';
import type { ChartState, Language, Theme } from '../../src/types.ts';
import { colored, expectCandles, firstHistory, mount, nextFrame, open } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

const DARK = { background: '#101114', up: '#75bbff' };
const LIGHT = { background: '#ffffff', up: '#175bb6' };

/** The candles, the page around the canvas and the state have the colors of this theme. */
async function expectLook(page: Page, { background, up }: typeof DARK): Promise<void> {
  await expect.poll(() => colored(page, up)).toBeGreaterThan(100);
  const rgb = `rgb(${[1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16)).join(', ')})`;
  await expect(page.locator('[role=group]').first()).toHaveCSS('background-color', rgb);
  expect(await page.evaluate(() => window.chart.chart.state.theme)).toMatchObject({ background, up });
}

test('without modules: the default look', async ({ page }) => {
  await mount(page, { bare: true });
  await expectLook(page, DARK);
  expect(
    await page.evaluate(() => [window.chart.chart.state.theme === window.harness.dark, window.chart.errors]),
  ).toEqual([true, []]);
});

test('theme(light) in the list: the first frame is light', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { mount, theme, light, generateBars } = window.harness;
    const { box, canvas } = mount({ bare: true, pages: [generateBars(120)], chart: { modules: [theme(light)] } });
    const root = box.querySelector<HTMLElement>('[role=group]')!;
    const seen = new Set<string>();
    // As the chart draws before this callback, that is what each frame shows.
    for (let i = 0; i < 20; i++) {
      seen.add(root.style.backgroundColor);
      const { width } = canvas('base');
      if (width) {
        seen.add(`rgb(${window.harness.pixel(canvas('base'), 0, 0).slice(0, 3).join(', ')})`);
      }
      await new Promise(requestAnimationFrame);
    }
    return { colors: [...seen], candles: window.harness.count(canvas('base'), light.up) > 0 };
  });
  expect(seen.candles).toBe(true);
  // A canvas that is still transparent shows the root behind it.
  expect(seen.colors.filter((color) => color !== 'rgb(0, 0, 0)')).toEqual(['rgb(255, 255, 255)']);
});

test('update from theme(dark) to theme(light): one frame, no request, the kept module is not attached again', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    window.states = [];
    window.studies = [harness.study('kept')];
    const modules = [harness.theme(harness.dark), ...window.studies];
    window.chart = harness.mount({ bare: true, chart: { modules, onChange: (state) => window.states.push(state) } });
  });
  await expectLook(page, DARK);
  await firstHistory(page);
  const result = await page.evaluate(async () => {
    const { chart, harness, studies, states } = window;
    const { picture } = chart.chart as unknown as { picture: { draw(): void } };
    const draw = picture.draw.bind(picture);
    let frames = 0;
    picture.draw = () => (frames++, draw());
    const [calls, reports] = [chart.feed.calls.length, states.length];
    chart.chart.update({ modules: [harness.theme(harness.light), ...studies] });
    for (let i = 0; i < 3; i++) {
      await new Promise(requestAnimationFrame);
    }
    const { attached, cleaned } = studies[0]!.seen;
    return {
      frames,
      attached,
      cleaned,
      calls: chart.feed.calls.length - calls,
      told: states.slice(reports).map(({ status, theme }) => `${status} ${theme.background}`),
    };
  });
  expect(result).toEqual({ frames: 1, attached: 1, cleaned: 0, calls: 0, told: ['ready #ffffff'] });
  await expectLook(page, LIGHT);
});

test('two themes: the last one wins, and the first one is back when it leaves', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const looks = [harness.theme(harness.light), harness.theme(harness.dark)];
    Object.assign(window, { looks });
    window.chart = harness.mount({ bare: true, chart: { modules: looks } });
  });
  await expectLook(page, DARK);
  const list = (from: number, to: number) =>
    page.evaluate(
      ([from, to]) =>
        window.chart.chart.update({ modules: (window as unknown as { looks: ModuleEntry[] }).looks.slice(from, to) }),
      [from, to],
    );
  await list(0, 1);
  await expectLook(page, LIGHT);
  await list(0, 0);
  await expectLook(page, DARK);
  expect(await errors(page)).toEqual([]);
});

for (const up of ['nope', 'var(--up)']) {
  test(`theme({ ...dark, up: '${up}' }): the module fails, and the chart keeps the look it has without it`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((up) => {
      const { mount, theme, light, dark } = window.harness;
      window.chart = mount({ bare: true, chart: { modules: [theme({ ...dark, up })] } });
      window.charts = [mount({ bare: true, chart: { modules: [theme(light), theme({ ...dark, up })] } })];
    }, up);
    await expectLook(page, DARK);
    expect(await rows(page)).toEqual(['theme: error']);
    expect(await errors(page)).toEqual([`module-failed Module "theme" failed: Invalid theme color "up": ${up}`]);
    const other = () =>
      page.evaluate(() => window.harness.count(window.charts[0]!.canvas('base'), window.harness.light.up));
    await expect.poll(other).toBeGreaterThan(100);
  });
}

for (const background of ['transparent', 'rgba(255, 255, 255, 0.3)']) {
  test(`theme({ ...light, background: '${background}' }): mixed with black, and the last price stands out from its tag`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const drawn: unknown[] = [];
      Object.assign(window, { drawn });
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
        drawn.push(this.fillStyle);
        original.call(this, text, x, y);
      };
    });
    await open(page);
    await page.evaluate((background) => {
      const { mount, theme, light } = window.harness;
      window.chart = mount({ bare: true, chart: { modules: [theme({ ...light, background })] } });
    }, background);
    const { up } = LIGHT;
    await expect.poll(() => colored(page, up)).toBeGreaterThan(100);
    await nextFrame(page);
    // The tag of the last price is the last text of a frame without a crosshair.
    const [corner, tag] = await page.evaluate(() => [
      window.harness.pixel(window.chart.canvas('base'), 0, 0),
      (window as unknown as { drawn: unknown[] }).drawn.at(-1),
    ]);
    const channel = background === 'transparent' ? 0 : 77;
    expect(corner).toEqual([channel, channel, channel, 255]);
    expect(tag).toBe(`#${channel.toString(16).padStart(2, '0').repeat(3)}`);
    expect(await errors(page)).toEqual([]);
  });
}

for (const fontFamily of ['var(--font)', '', 'bold 20px Arial']) {
  test(`theme({ ...light, fontFamily: '${fontFamily}' }): a canvas cannot read it, so the module fails`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((fontFamily) => {
      const { mount, theme, light } = window.harness;
      document.documentElement.style.setProperty('--font', 'Georgia');
      window.chart = mount({ bare: true, chart: { modules: [theme({ ...light, fontFamily })] } });
    }, fontFamily);
    await expectLook(page, DARK);
    expect(await rows(page)).toEqual(['theme: error']);
    expect(await errors(page)).toEqual([
      `module-failed Module "theme" failed: Invalid theme fontFamily: ${fontFamily}`,
    ]);
  });
}

test('a font that the browser does not have is a theme like any other', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(() => {
    const { resolveTheme, light } = window.harness;
    const families = ['Nobody Has This, serif', '"Nobody Has This"', 'system-ui', 'ui-monospace', "'Żółw', Arial"];
    return families.map((fontFamily) => resolveTheme({ ...light, fontFamily }).theme.fontFamily === fontFamily);
  });
  expect(seen).toEqual([true, true, true, true, true]);
});

test('a theme and a language whose extras refer to themselves, listed again as equal objects', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, theme, language, dark, pl } = window.harness;
    const modules = () => {
      const tokens: Record<string, unknown> = {};
      tokens.self = tokens;
      return [theme({ ...dark, tokens } as Theme), language({ ...pl, tokens } as Language)];
    };
    window.chart = mount({ bare: true, chart: { modules: modules() } });
    Object.assign(window, { listAgain: () => window.chart.chart.update({ modules: modules() }) });
  });
  await expectLook(page, DARK);
  const state = () =>
    page.evaluate(() => {
      const { symbol, status, live } = window.chart.chart.state;
      return `${symbol} ${status} ${live}`;
    });
  expect(await state()).toBe('AAPL ready true');
  const seen = await page.evaluate(() => {
    const { chart, box } = window.chart;
    const inside = chart as unknown as { palette: { theme: Theme }; language: Language };
    const { theme, language } = chart.state;
    const changes = new MutationObserver(() => {});
    changes.observe(box, { attributes: true, childList: true, subtree: true });
    (window as unknown as { listAgain(): void }).listAgain();
    return {
      extras: 'tokens' in theme || 'tokens' in language,
      // The state and the chart keep one object, so a tick has nothing to compare.
      kept: [chart.state.theme, inside.palette.theme].every((each) => each === theme),
      spoken: [chart.state.language, inside.language].every((each) => each === language),
      changes: changes.takeRecords().length,
    };
  });
  expect(seen).toEqual({ extras: false, kept: true, spoken: true, changes: 0 });
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(page.getByRole('status')).toHaveText('Nieaktualne');
  expect(await state()).toBe('AAPL ready false');
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.pages = [window.harness.generateBars(120)];
    chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(state).toBe('MSFT ready true');
  expect(await errors(page)).toEqual([]);
});

test('that a module failed and that the prices are not live can be read in a chart that is too low for their rows', async ({
  page,
}) => {
  await mount(page, { width: 360, height: 64 });
  await expectCandles(page);
  await page.evaluate(() => {
    const { study, theme, dark } = window.harness;
    window.chart.chart.update({ modules: [study('good'), theme({ ...dark, up: 'nope' })] });
  });
  await nextFrame(page);
  const left = (part: string) =>
    page.evaluate((part) => window.chart.box.querySelector(`[data-part=${part}]`)!.getBoundingClientRect().left, part);
  expect(await left('legend-row')).toBe(await left('legend'));
  await page.evaluate(() => window.chart.feed.disconnect());
  await nextFrame(page);
  const seen = await page.evaluate(async () => {
    const [failed, good] = window.chart.box.querySelectorAll('[data-part=legend-row]');
    const stale = window.chart.box.querySelector('[data-part=stale]')!;
    // Knows what the elements around them cut off.
    const visible = await new Promise<number[]>((resolve) => {
      const observer = new IntersectionObserver((entries) => resolve(entries.map((entry) => entry.intersectionRatio)));
      for (const part of [failed!, stale]) {
        observer.observe(part);
      }
    });
    const shown = [failed!, good!].map((row) => getComputedStyle(row).visibility);
    return { texts: [failed!.textContent, stale.textContent], visible, shown };
  });
  expect(seen).toEqual({ texts: ['theme: error', 'Not live'], visible: [1, 1], shown: ['visible', 'hidden'] });
});

test('the mark that prices are not live stands after them, and before them while a message does', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => window.chart.feed.disconnect());
  /** The lines of the legend, from the left. */
  const lines = async () => {
    await nextFrame(page);
    return page.evaluate(() => {
      const lines: Record<number, string[]> = {};
      const parts = [
        ...window.chart.box.querySelectorAll('[data-part=legend], [data-part=stale], [data-part=legend-row]'),
      ];
      const places = parts.map((part) => ({ part, ...part.getBoundingClientRect().toJSON() }));
      for (const { part, top } of places.sort((a, b) => a.left - b.left)) {
        (lines[top] ??= []).push(part.textContent!.slice(0, 5));
      }
      return Object.values(lines);
    });
  };
  expect(await lines()).toEqual([['AAPL ', 'Not l']]);
  await page.evaluate(() => {
    const { study, theme, dark } = window.harness;
    window.chart.chart.update({ modules: [study('good'), theme({ ...dark, up: 'nope' })] });
  });
  expect(await lines()).toEqual([['Not l', 'theme'], ['AAPL '], ['good1']]);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  expect(await lines()).toEqual([['AAPL ', 'Not l']]);
});

test('a lazy theme: default look first, then the theme, zoom and prices unchanged', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    let arrive!: () => void;
    const code = new Promise<void>((resolve) => (arrive = resolve));
    Object.assign(window, { arrive });
    const entry = () => code.then(() => harness.theme(harness.light));
    window.chart = harness.mount({ bare: true, chart: { modules: [entry] } });
  });
  await expectLook(page, DARK);
  const look = () =>
    page.evaluate(async () => {
      const { chart, box, feed } = window.chart;
      const { viewState } = chart as unknown as { viewState: { shown: object } };
      return [viewState.shown, box.querySelector('[data-part=legend]')!.textContent, feed.calls];
    });
  await page.evaluate(() => {
    const { controls } = window.chart.chart as unknown as { controls: { zoomBy(x: number, factor: number): void } };
    controls.zoomBy(300, 1.5);
  });
  await nextFrame(page);
  const before = await look();
  await page.evaluate(() => (window as unknown as { arrive(): void }).arrive());
  await expectLook(page, LIGHT);
  expect(await look()).toEqual(before);
});

test('a layer is drawn with the new theme in the frame that shows it', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const { harness } = window;
    const drawn: string[] = [];
    const { chart, canvas } = harness.mount({ theme: 'dark' });
    const module = harness.study('own', {
      layer: { draw: (_, { theme }) => void drawn.push(theme.background) },
    });
    chart.update({ modules: [module] });
    // Prices that arrive later would tell the state once more.
    while (!drawn.length || chart.state.status !== 'ready') {
      await new Promise(requestAnimationFrame);
    }
    const states: ChartState[] = [];
    module.seen.chart!.watch((state) => states.push(state));
    drawn.length = 0;
    chart.update({ modules: [module, harness.theme(harness.light)] });
    while (!drawn.length) {
      await new Promise(requestAnimationFrame);
    }
    const corner = harness.pixel(canvas('base'), 0, 0);
    return { drawn, corner, told: states.map(({ theme }) => theme.background) };
  });
  expect(seen).toEqual({ drawn: ['#ffffff'], corner: [255, 255, 255, 255], told: ['#101114', '#ffffff'] });
});
