// The language as a module: every text that a trader can read, numbers and dates.
import { expect, test, type Page } from '@playwright/test';
import {
  confirmLive,
  expectCandles,
  exposeContext,
  loseContext,
  mount,
  mountReporting,
  nextFrame,
  noWebGl,
  open,
  recordTexts,
} from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

const root = (page: Page) => page.locator('[role=group]');
const message = (page: Page) => page.locator('[data-part=message] > div');
const legend = (page: Page) => page.locator('[data-part=legend]');

/** Changes the list to Polish, or to no language at all. */
const speak = (page: Page, polish: boolean) =>
  page.evaluate((polish) => {
    const { language, pl, theme, colors } = window.harness;
    window.chart.chart.update({ modules: [theme(colors), ...(polish ? [language(pl)] : [])] });
  }, polish);

const stateMessage = (page: Page) => page.evaluate(() => window.chart.chart.state.message);

test('without modules: English, lang="en"', async ({ page }) => {
  await mount(page, { bare: true, pages: ['pending'] });
  await expect(root(page)).toHaveAttribute('lang', 'en');
  await expect(root(page)).toHaveAttribute('aria-roledescription', 'chart');
  await expect(message(page)).toHaveText('Loading');
  expect(await page.evaluate(() => window.chart.chart.state.language)).toEqual({});
});

test('language(pl): the mark, the accessible name, lang, numbers and dates', async ({ page }) => {
  await recordTexts(page);
  await mount(page, { bare: true, priceOffset: 12000 });
  await page.evaluate(() => {
    const { language, pl, study } = window.harness;
    window.chart.chart.update({ modules: [study('main '), study('own ', { own: true }), language(pl)] });
  });
  await expect(legend(page)).toContainText(/Zamkn\.\s12\s\d{3},\d\d$/);
  await expect(root(page)).toHaveAttribute('lang', 'pl');
  await expect(root(page)).toHaveAttribute('aria-roledescription', 'wykres');
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(page.getByRole('status')).toHaveText('Nieaktualne');
  await nextFrame(page);
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, 12\s\d{3},\d\d, Nieaktualne$/);
  const texts = await page.evaluate(() =>
    (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text),
  );
  expect(texts).toContain('kwi');
  expect(texts.at(-1)).toMatch(/^12\s\d{3},\d\d$/);
  // What a module formats as its pane does.
  expect(await rows(page)).toEqual([
    expect.stringMatching(/^main 12\s\d{3},\d\d$/),
    expect.stringMatching(/^own 12\s\d{3},\d{4}$/),
  ]);
  expect(await page.evaluate(() => window.chart.chart.state.language.locale)).toBe('pl');
  expect(await errors(page)).toEqual([]);
});

test('switching the language changes the text that is shown, whatever it is', async ({ page }) => {
  await exposeContext(page);
  const expectBoth = async (polish: string, english: string) => {
    await expect(message(page)).toHaveText(english);
    for (const [on, text] of [
      [true, polish],
      [false, english],
    ] as const) {
      await speak(page, on);
      // At once, and not after a frame.
      expect(await message(page).textContent()).toBe(text);
    }
  };
  await mount(page, { pages: ['pending'] });
  await expectBoth('Ładowanie', 'Loading');
  await mount(page, { pages: [[]] });
  await expectBoth('Brak danych', 'No data');

  await mountReporting(page, { info: { intervals: ['1h'] } });
  await expectBoth('Interwał niedostępny', 'Interval not available');
  await speak(page, true);
  await expect(page.getByRole('button', { name: 'Ponów' })).toBeVisible();
  // The state says what the chart shows, and its change is told.
  expect(await stateMessage(page)).toBe('Interwał niedostępny');
  expect(await page.evaluate(() => window.states.map((state) => state.message))).toEqual([
    'Interval not available',
    'Interwał niedostępny',
    'Interval not available',
    'Interwał niedostępny',
  ]);
  // Developers read English.
  expect(await errors(page)).toEqual(['interval-unavailable "1D" is not in the intervals of "AAPL": 1h']);

  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => window.chart.feed.disconnect());
  await expect(page.getByRole('status')).toHaveText('Not live');
  await speak(page, true);
  expect(await page.getByRole('status').textContent()).toBe('Nieaktualne');

  await loseContext(page);
  await speak(page, false);
  await nextFrame(page);
  await expectBoth(
    'Nie można narysować wykresu: przeglądarka utraciła kontekst graficzny. Jeśli wykres nie wróci, odśwież stronę',
    'Cannot draw the chart: the browser lost its graphics context. If the chart does not come back, reload the page',
  );
});

test('a message of the datafeed stays as it is, and the page hears it that way', async ({ page }) => {
  await mountReporting(page, { unknownSymbol: true });
  await expect(message(page)).toHaveText('Unknown symbol');
  await speak(page, true);
  await expect(page.getByRole('button', { name: 'Ponów' })).toBeVisible();
  await expect(message(page)).toHaveText('Unknown symbol');
  expect(await stateMessage(page)).toBe('Unknown symbol');
});

test('a chart that can neither load nor draw says why it could not load, as its state does', async ({ page }) => {
  await mount(page, { unknownSymbol: true });
  await expect(message(page)).toHaveText('Unknown symbol');
  await page.evaluate(() => {
    const { baseLayer } = (window.chart.chart as unknown as { picture: { baseLayer: { draw(): void } } }).picture;
    baseLayer.draw = () => {
      throw new Error('boom');
    };
    window.chart.setLook({ theme: 'light' });
  });
  await nextFrame(page);
  expect([...new Set(await errors(page))]).toEqual([
    'datafeed Unknown symbol',
    'render-failed Cannot draw the chart: boom',
  ]);
  await expect(message(page)).toHaveText('Unknown symbol');
  expect(await stateMessage(page)).toBe('Unknown symbol');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('a chart that cannot draw, for a reason that cannot be read, in Polish', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { baseLayer } = (window.chart.chart as unknown as { picture: { baseLayer: { draw(): void } } }).picture;
    baseLayer.draw = () => {
      throw Object.create(null);
    };
  });
  await speak(page, true);
  await expect(message(page)).toHaveText('Nie można narysować wykresu: nieznana przyczyna');
  expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: unknown reason']);
});

test('a page with another lang attribute, and languages without texts or without a locale', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(() => {
    document.documentElement.lang = 'de';
    const { mount, language, pl, study } = window.harness;
    const element = document.createElement('input');
    return [undefined, pl, { locale: 'pl' }, { texts: { Loading: 'Laden' } }].map((each) => {
      const own = [study('own', { element }), ...(each ? [language(each)] : [])];
      const { box } = mount({ bare: true, chart: { modules: own } });
      return ['[role=group]', '[data-part=top-row]'].map((part) => box.querySelector(part)!.getAttribute('lang'));
    });
  });
  expect(seen).toEqual([
    ['en', 'en'],
    ['pl', 'pl'],
    ['en', 'en'],
    ['', ''],
  ]);
});

test('a module that failed, in Polish', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => {
    const { language, pl, theme, dark, colors } = window.harness;
    window.chart.chart.update({ modules: [theme(colors), language(pl), theme({ ...dark, up: 'nope' })] });
  });
  await expectCandles(page);
  await nextFrame(page);
  expect(await rows(page)).toEqual(['theme: błąd']);
  // Its name too, if the page has a text for it.
  await page.evaluate(() => {
    const { language, pl, volume } = window.harness;
    const broken = {
      ...volume(),
      attach: () => {
        throw new Error('boom');
      },
    };
    window.chart.chart.update({ modules: [language({ ...pl, texts: { ...pl.texts, volume: 'Wolumen' } }), broken] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Wolumen: błąd']);
  await speak(page, true);
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
});

test('a focused chart, whose name holds back new prices, takes the new language', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  await root(page).focus();
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, \d+\.\d\d at \d+:\d\d:\d\d\s[AP]M$/);
  await speak(page, true);
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, \d+,\d\d o \d+:\d\d:\d\d$/);
});

test.describe('in a German browser', () => {
  test.use({ locale: 'de-DE' });

  test('without a locale numbers are those of the browser, and the texts stay English', async ({ page }) => {
    await mount(page, { bare: true });
    await expect(legend(page)).toContainText(/Close\s\d+,\d\d$/);
    await expect(root(page)).toHaveAttribute('lang', 'en');
    await page.evaluate(() => {
      const { language } = window.harness;
      window.chart.chart.update({ modules: [language({ texts: { 'Not live': 'Nicht aktuell' } })] });
      window.chart.feed.disconnect();
    });
    await expect(page.getByRole('status')).toHaveText('Nicht aktuell');
    await expect(legend(page)).toContainText(/Close\s\d+,\d\d$/);
  });
});

test('an interval that the page writes in its own way, in the legend and in the name for a screen reader', async ({
  page,
}) => {
  await mount(page, { bare: true });
  const interval = await page.evaluate(() => window.chart.chart.state.interval);
  await page.evaluate(
    (interval) => window.chart.chart.update({ modules: [window.harness.language({ texts: { [interval]: 'OURS' } })] }),
    interval,
  );
  await expect(legend(page)).toContainText('· OURS ·');
  await expect(page.getByRole('group', { name: /, OURS, \d/ })).toBeVisible();
});

test('charts with different themes and languages on one page', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, theme, language, dark, light, pl } = window.harness;
    const [polish, bright] = [language(pl), theme(light)];
    // Two of them share a module object.
    const lists = [[], [bright, polish], [theme(dark), language({ locale: 'de-DE' })], [bright]];
    window.charts = lists.map((modules) => mount({ bare: true, width: 400, height: 200, chart: { modules } }));
  });
  const seen = () =>
    page.evaluate(() =>
      window.charts.map(({ box, canvas }) => {
        const { count, light, dark } = window.harness;
        const look = [light, dark].map(({ up }) => count(canvas('base'), up) > 0);
        const price = /\s\d+(.)\d\d$/.exec(box.querySelector('[data-part=legend]')!.textContent!)?.[1];
        return [...look, price, box.querySelector<HTMLElement>('[role=group]')!.lang];
      }),
    );
  await expect.poll(seen).toEqual([
    [false, true, '.', 'en'],
    [true, false, ',', 'pl'],
    [false, true, ',', 'en'],
    [true, false, '.', 'en'],
  ]);
});

test('without WebGL2: the color of the theme, the text of the language, and no element', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  await page.evaluate(() => {
    const { mount, theme, language, light, pl, study } = window.harness;
    const element = Object.assign(document.createElement('input'), { id: 'own' });
    const modules = [theme(light), language(pl), study('own', { element, own: true })];
    window.chart = mount({ bare: true, chart: { modules } });
  });
  const POLISH = 'Ta przeglądarka nie obsługuje WebGL2';
  const text = message(page);
  expect(await text.textContent()).toBe(POLISH);
  await expect(text).toHaveCSS('color', 'rgb(26, 27, 34)');
  await expect(root(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(root(page)).toHaveAttribute('lang', 'pl');
  await expect(page.locator('#own')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
  const state = () =>
    page.evaluate(() => {
      const { message, theme, language } = window.chart.chart.state;
      return [message, theme.background, language.locale];
    });
  expect(await state()).toEqual([POLISH, '#ffffff', 'pl']);
  // And the default look without them. What developers get stays English.
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  const english = 'WebGL2 is not available in this browser';
  await expect(text).toHaveText(english);
  await expect(root(page)).toHaveCSS('background-color', 'rgb(16, 17, 20)');
  expect(await state()).toEqual([english, '#101114', undefined]);
  expect(await errors(page)).toEqual([`webgl-unavailable ${english}`]);
});
