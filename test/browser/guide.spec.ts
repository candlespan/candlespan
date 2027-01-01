// The code in the documents, run as it stands there. That it compiles is a unit test.
import { expect, test, type Page } from '@playwright/test';
import { fakeBinance } from '../examples-binance.ts';
import { generateBars } from '../helpers/bars.ts';
import type { Sample } from '../helpers/documents.ts';
import type { ManyFeed } from '../helpers/others.ts';
import { control, expectCandles, nextFrame, open, openFrame, openList } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { at, drag, move } from './input-setup.ts';
import { errors, rows, trackActive } from './modules-setup.ts';
import type { MountOptions } from './page.ts';
import { samples, serve } from './samples-setup.ts';

declare global {
  interface Window {
    askedPrice: Promise<number | null>;
    feed: ManyFeed;
  }
}

/** Without what is only a part of a module, and shows nothing alone. */
const guide = samples.filter(
  ({ path, code }) => path === 'docs/modules.md' && !code.includes('): Hit =>') && !code.includes('}: ModuleChart, '),
);

/** The sample of the guide that exports `name`. */
const sampleOf = (name: string) =>
  guide.find(({ code }) => new RegExp(`^export (function|const) ${name}\\b`, 'm').test(code))!;

/** A chart in window.chart with the module that `name` in the guide creates. The prices are from 101 to 109. */
async function mountSample(page: Page, name: string, step = 86_400_000, ...args: number[]): Promise<void> {
  await open(page);
  const url = await serve(page, sampleOf(name));
  await page.evaluate(
    async ({ url, name, step, args }) => {
      const create = (await import(url))[name] as (...args: number[]) => ReturnType<Window['harness']['study']>;
      window.chart = window.harness.mount({ step, chart: { modules: [create(...args)] } });
    },
    { url, name, step, args },
  );
  await expectCandles(page);
  await nextFrame(page);
}

/** Outside of the guide some samples only show a part, or need a datafeed for the TradingView library, a server, a user or a desk. */
const isWhole = ({ code }: Sample) =>
  /\b(createChart|defineIndicator)\(/.test(code) &&
  !code.includes('ForeignDatafeed') &&
  !code.includes("fetch('/api/order-flow'") &&
  !code.includes('desk: Desk') &&
  !/^declare const (api|user)\b/m.test(code);

for (const sample of samples.filter((each) => guide.includes(each) || isWhole(each))) {
  test(`the sample in line ${sample.line} of ${sample.path} runs`, async ({ page }) => {
    const thrown: string[] = [];
    page.on('pageerror', (error) => thrown.push(String(error)));
    page.on('console', (message) => message.type() === 'error' && thrown.push(message.text()));
    for (const url of ['**/my/alerts', '**/my/markets/*', '**/market/volume']) {
      await page.route(url, (route) => route.fulfill({ json: [] }));
    }
    if (sample.code.includes('createDatafeed(window)')) {
      await fakeBinance(page);
    }
    await open(page);
    const url = await serve(page, sample);
    // What the page gives beside the element and the prices: a list or a button of its own, a function that finds symbols, a user, a storage, a second datafeed, a price, trading hours or a language.
    const withSelect = sample.code.includes('HTMLSelectElement');
    const withShell = sample.code.includes('shell.querySelector');
    const withSecond = sample.code.includes('indexes: Datafeed');
    const withPrice = sample.code.includes('entry: number');
    const withPlace = sample.code.includes('(place: HTMLElement)');
    const withBoxes = sample.code.includes('(boxes: HTMLElement[]');
    const withHeader = sample.code.includes('header: HTMLElement');
    const withUser = /\buser(Id)?: string\)/.test(sample.code);
    const withButton = sample.code.includes('button: HTMLButtonElement');
    const withHours = sample.code.includes('builtIntervals(');
    const withLanguage = sample.code.includes('picked: Picked');
    await page.evaluate(
      async ([
        url,
        withSelect,
        withShell,
        withSecond,
        withPrice,
        withPlace,
        withBoxes,
        withHeader,
        withUser,
        withButton,
        withHours,
        withLanguage,
      ]) => {
        const { harness } = window;
        const feed = new harness.FakeDatafeed();
        feed.pages = [harness.generateBars(300)];
        if (withHours) {
          feed.info = { ...feed.info, hours: '24/7' };
        }
        const box = document.body.appendChild(document.createElement('div'));
        Object.assign(box, { id: 'chart' }).style.height = '500px';
        if (withShell) {
          box.innerHTML = '<div class="header"></div><div class="plot"></div>';
        }
        if (withShell) {
          (box.lastElementChild as HTMLElement).style.height = '400px';
        }
        const [[name, value] = []] = Object.entries<any>(await import(url));
        if (!name) {
          return; // the quick start is no function, it has made its chart
        }
        if (name.startsWith('show')) {
          const other = Object.assign(async () => [], { id: 'ann', read: () => ({}), write() {} });
          // Several charts, and the row above them.
          if (withHeader) {
            return void value([box], box.parentElement!.insertBefore(document.createElement('div'), box), feed);
          }
          return void (await value(
            withBoxes ? [box] : box,
            feed,
            withSelect
              ? document.createElement('select')
              : withSecond
                ? feed
                : withPrice
                  ? 100
                  : withUser
                    ? 'ann'
                    : withButton
                      ? document.createElement('button')
                      : withLanguage
                        ? 'pl'
                        : other,
          ));
        }
        if (name === 'pair') {
          return void value(box, box.parentElement!.appendChild(box.cloneNode()), feed);
        }
        if (name === 'PriceView') {
          return new value(box, feed).setLook('light');
        }
        const made =
          typeof value === 'function'
            ? withPlace
              ? value(document.body.appendChild(document.createElement('div')))
              : value()
            : value;
        const module =
          'calculate' in made ? harness.indicators({ available: [made], initial: [{ id: made.id }] }) : made;
        harness.createChart(box, { symbol: 'DEMO', interval: '1m', datafeed: feed, modules: [module] });
      },
      [
        url,
        withSelect,
        withShell,
        withSecond,
        withPrice,
        withPlace,
        withBoxes,
        withHeader,
        withUser,
        withButton,
        withHours,
        withLanguage,
      ] as const,
    );
    // Prices, and with Polish or a format of the page other ones than usual.
    await expect(page.locator('[data-part=legend]').first()).toContainText(/(Close|Zamkn\.)\s.*\d/);
    await nextFrame(page);
    await expect(page.locator('[data-part=legend-row]', { hasText: /error|błąd/ })).toHaveCount(0);
    expect(thrown).toEqual([]);
  });
}

test('README: the chart of the quick start takes the changes that are shown below it', async ({ page }) => {
  const [quickStart, changes] = ['const datafeed: Datafeed', 'chart.reload()'].map((code) =>
    samples.find((each) => each.path === 'README.md' && each.code.includes(code))!,
  );
  await open(page);
  const kept = quickStart!.code.replace('createChart(document', 'export const chart = createChart(document');
  const urls = [await serve(page, { ...quickStart!, code: kept }), await serve(page, changes!)];
  await page.evaluate(async ([quickStart, changes]) => {
    const box = document.body.appendChild(document.createElement('div'));
    Object.assign(box, { id: 'chart' }).style.height = '480px';
    const { chart } = await import(quickStart!);
    window.chart = { chart } as typeof window.chart;
    const { show } = await import(changes!);
    // Without the end, or there would be nothing to look at.
    show({ update: (to: object) => chart.update(to), reload: () => chart.reload(), destroy() {} });
  }, urls);
  const shown = () =>
    page.evaluate(() => {
      const { symbol, interval, status, live, message } = window.chart.chart.state;
      const { bars } = (window.chart.chart as unknown as { loader: { bars: { time: number }[] } }).loader;
      const minutes = bars.length && (bars.at(-1)!.time - bars.at(-2)!.time) / 60_000;
      return { symbol, interval, status, live, message, minutes };
    });
  await expect
    .poll(shown)
    .toEqual({ symbol: 'OTHER', interval: '1h', status: 'ready', live: true, message: null, minutes: 60 });
});

test('the indicator of the guide: the highest and the lowest price of the last 20 bars', async ({ page }) => {
  await open(page);
  const url = await serve(page, sampleOf('channel'));
  const wrong = await page.evaluate(async (url) => {
    const { channel } = await import(url);
    const bars = window.harness.generateBars(100);
    const { high, low } = channel.calculate(bars, { length: 20 });
    return bars.flatMap((_, i) => {
      const last = bars.slice(i - 19, i + 1);
      const right =
        i < 19 ? [NaN, NaN] : [Math.max(...last.map((bar) => bar.high)), Math.min(...last.map((bar) => bar.low))];
      return Object.is(high[i], right[0]) && Object.is(low[i], right[1]) ? [] : [i];
    });
  }, url);
  expect(wrong).toEqual([]);
});

test('bar-size: a pane of its own with the size of the bar under the crosshair', async ({ page }) => {
  await mountSample(page, 'barSize');
  const { sizes, panes } = await page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as {
      picture: { layout: { panes: { range: { min: number } }[] } };
    };
    const sizes = window.harness
      .generateBars(120, { step: 86_400_000 })
      .map(({ high, low }) => `Bar size${(high - low).toFixed(4)}`);
    return { sizes, panes: picture.layout.panes.length };
  });
  expect(panes).toBe(2);
  expect(await rows(page)).toEqual([sizes.at(-1)]);
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  const [row] = await rows(page);
  expect(row).not.toBe(sizes.at(-1));
  expect(sizes).toContain(row);
  expect(await errors(page)).toEqual([]);
});

test('other-price: the price of the other symbol at the bar under the crosshair, by its date', async ({ page }) => {
  await open(page);
  const url = await serve(page, sampleOf('otherPrice'));
  await page.evaluate(async (url) => {
    const { otherPrice } = await import(url);
    const feed = new window.harness.ManyFeed();
    const { getBars } = feed;
    // It has a day off, so its bars have another index than those of the chart.
    feed.getBars = async (request) =>
      (await getBars.call(feed, request)).filter(
        (_, i, { length }) => request.symbol.id === 'AAPL' || i !== length - 20,
      );
    window.feed = feed;
    window.chart = window.harness.mount({ chart: { interval: '1D', datafeed: feed, modules: [otherPrice()] } });
  }, url);
  const closes = await page.evaluate(() =>
    window.feed.barsOf('SPX', '1D').map(({ close }) => `SPX${close.toFixed(2)}`),
  );
  await expect.poll(() => rows(page)).toEqual([closes.at(-1)]);
  await control(page, 'moveCrosshair', 0); // at the last bar
  for (const back of [18, 19, 20]) {
    await control(page, 'moveCrosshair', back === 18 ? -18 : -1);
    // At the day off it still has the close of the day before.
    expect(await rows(page)).toEqual([closes.at(back === 19 ? -21 : -1 - back)]);
  }
  expect(await errors(page)).toEqual([]);
});

test('level: Enter takes the price from the field, Escape does not, and the focus goes back to the button', async ({
  page,
}) => {
  await mountSample(page, 'level');
  const button = page.getByRole('button', { name: 'Change the level' });
  const field = page.getByRole('spinbutton', { name: 'Price' });
  for (const [text, key, label] of [
    ['99.5', 'Enter', 'Level 99.50'],
    ['50', 'Escape', 'Level 99.50'],
  ] as const) {
    await openList(page);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(field).toBeFocused();
    await field.fill(text);
    await page.keyboard.press(key);
    await expect(field).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect.poll(() => rows(page)).toEqual([label]);
  }
  expect(await errors(page)).toEqual([]);
});

test('level: Enter without a price changes nothing and does not send the form around the chart', async ({ page }) => {
  await mountSample(page, 'level');
  await page.evaluate(() => {
    const form = document.body.appendChild(document.createElement('form'));
    form.append(window.chart.box);
    form.onsubmit = (event) => {
      event.preventDefault();
      form.className = 'sent';
    };
  });
  await openList(page);
  await page.getByRole('button', { name: 'Change the level' }).press('Enter');
  const field = page.getByRole('spinbutton', { name: 'Price' });
  for (const [text, label] of [
    ['', 'Level 100.00'],
    ['0', 'Level 100.00'],
    ['-5', 'Level 100.00'],
    ['99.5', 'Level 99.50'],
  ] as const) {
    await field.fill(text);
    await field.press('Enter');
    await expect.poll(() => rows(page)).toEqual([label]);
    await expect(page.locator('form'), `with "${text}"`).not.toHaveClass('sent');
  }
  await expect(field).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('note: it stands at its price until its button is pressed', async ({ page }) => {
  await mountSample(page, 'note');
  await expect(page.getByRole('button', { name: 'Remove the note' })).toHaveCount(0); // the price is not in the picture
  await control(page, 'scalePrice', 3);
  const label = page.getByText('Note 100.00');
  const button = page.getByRole('button', { name: 'Remove the note' });
  const y = await page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as {
      picture: { drawn: { frames: { y(value: number): number }[] } };
    };
    return window.chart.canvas('base').getBoundingClientRect().top + picture.drawn.frames[0]!.y(100);
  });
  const box = (await label.locator('..').boundingBox())!;
  expect(Math.abs(box.y + box.height / 2 - y)).toBeLessThan(1);
  await button.click();
  await expect(button).toHaveCount(0);
  await expect(page.locator('[aria-roledescription]')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('movable-level: a drag moves the line, Escape puts it back, the right button takes it to its start', async ({
  page,
}) => {
  await mountSample(page, 'movableLevel', 86_400_000, 105);
  const y = Math.round(await heightOf(page, 105));
  const isAt = async (y: number) => {
    await move(page, 300, y);
    return (await page.locator('[role=group]').evaluate((root) => root.style.cursor)) === 'ns-resize';
  };
  expect([await isAt(y), await isAt(y + 40)]).toEqual([true, false]);
  // Taken 4 px beside it, it moves as far as the pointer.
  await drag(page, [300, y + 4], [300, y + 44]);
  await nextFrame(page);
  expect([await isAt(y), await isAt(y + 35), await isAt(y + 45)]).toEqual([false, true, true]);
  await move(page, 300, y + 40);
  await page.mouse.down();
  await move(page, 300, y, 3);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await nextFrame(page);
  expect([await isAt(y), await isAt(y + 40)]).toEqual([false, true]);
  await page.mouse.click(...(await at(page, 300, y + 40)), { button: 'right' });
  await nextFrame(page);
  expect([await isAt(y), await isAt(y + 40)]).toEqual([true, false]);
  expect(await errors(page)).toEqual([]);
});

test('ask-price: the next click gives the price, Escape gives null, and then the chart is as before', async ({
  page,
}) => {
  await mountSample(page, 'askPrice');
  const ask = () =>
    page.evaluate(() => {
      const { askPrice } = window.chart.chart.modules as unknown as { askPrice: { ask(): Promise<number | null> } };
      window.askedPrice = askPrice.ask();
    });
  const answer = () => page.evaluate(() => window.askedPrice);
  const y = await heightOf(page, 105);
  await ask();
  await page.mouse.click(...(await at(page, 300, y)));
  expect(await answer()).toBeCloseTo(105, 0);
  await ask();
  await page.keyboard.press('Escape');
  expect(await answer()).toBeNull();
  await ask();
  await ask();
  await page.mouse.click(...(await at(page, 400, y)));
  expect(await answer()).toBeCloseTo(105, 0);
  expect(await errors(page)).toEqual([]);
});

/** A chart with the movable level at `start`. Returns the prices that the page gets from it. */
async function mountMoved(page: Page, start: number, options: MountOptions = {}): Promise<string[]> {
  const moved: string[] = [];
  page.on('console', (message) => message.type() === 'log' && moved.push(message.text()));
  await open(page);
  const url = await serve(page, sampleOf('movableLevel'));
  await page.evaluate(
    async ({ url, start, options }) => {
      const { movableLevel } = await import(url);
      const modules = [movableLevel(start, (price: number) => console.log(price))];
      window.chart = window.harness.mount({ ...options, chart: { modules } });
    },
    { url, start, options },
  );
  await expectCandles(page);
  await nextFrame(page);
  return moved;
}

test('movable-level: what the page gets is on a tick', async ({ page }) => {
  const moved = await mountMoved(page, 105);
  const y = Math.round(await heightOf(page, 105));
  for (const by of [0, 13, 26]) {
    await drag(page, [300, y + by], [300, y + by + 13]);
    await nextFrame(page);
  }
  expect(moved).toHaveLength(3);
  for (const price of moved) {
    expect(price).toMatch(/^10\d(\.\d\d?)?$/);
  }
});

test('movable-level: a drag beyond the scale ends at the last tick on it', async ({ page }) => {
  // The scale goes from 2.404 to 2.476, so the nearest ticks to its ends are not on it.
  const quiet = generateBars(120, { step: 86_400_000 }).map((bar) => ({
    ...bar,
    open: 2.42,
    high: 2.47,
    low: 2.41,
    close: 2.46,
  }));
  const moved = await mountMoved(page, 2.44, { pages: [quiet] });
  for (const [from, to] of [
    [2.44, 490],
    [2.41, 1],
  ] as const) {
    await drag(page, [300, await heightOf(page, from)], [300, to]);
    await nextFrame(page);
  }
  expect(moved).toEqual(['2.41', '2.47']);
});

const menu = (page: Page) => page.getByRole('button', { name: /^Interval: / });
const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const shown = (page: Page) => page.evaluate(() => window.chart.chart.state.interval);

test('interval-menu with the keyboard', async ({ page }) => {
  await mountSample(page, 'intervalMenu');
  await menu(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(item(page, '1D')).toBeFocused();
  await expect(item(page, '1D')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(item(page, '1D')).toBeHidden();
  await expect(menu(page)).toBeFocused();
  await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('Space');
  await item(page, '1h').press('Enter');
  expect(await shown(page)).toBe('1h');
  await expect(menu(page)).toHaveAccessibleName('Interval: 1h');
  await expect(menu(page)).toBeFocused();
  await expect(item(page, '1h')).toBeHidden();

  // Tab goes through the list and on to the chart, and the list closes.
  await page.keyboard.press('Enter');
  await expect(item(page, '1h')).toBeFocused();
  await item(page, '1D').focus();
  await page.keyboard.press('Tab');
  await expect(item(page, '1h')).toBeHidden();
  await expect(menu(page)).not.toBeFocused();
  // A held Enter opens it and picks nothing.
  await menu(page).focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  await expect(item(page, '1h')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('interval-menu with the mouse: a press outside closes it, and the list ends inside the chart', async ({
  page,
}) => {
  await mountSample(page, 'intervalMenu');
  const box = () => page.locator('body > div').boundingBox();
  await menu(page).click();
  await expect(item(page, '1h')).toBeVisible();
  await menu(page).click();
  await expect(item(page, '1h')).toBeHidden();
  await menu(page).click();
  await page.mouse.click(400, 300);
  await expect(item(page, '1h')).toBeHidden();

  // A chart that is so low that the list has to scroll, and so narrow that it has to move.
  await page.evaluate(() => {
    Object.assign(window.chart.box.style, { height: '110px', width: '90px' });
    const { info } = window.chart.feed;
    window.chart.feed.info = {
      ...info,
      intervals: ['1m', '1h', '1D', '2h', '3h', '4h', '6h', '8h', '12h', '1W', '1M'],
    };
    window.chart.feed.pages = [window.harness.generateBars(120)];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await menu(page).click();
  const list = item(page, '1W').locator('..');
  const [outer, inner] = [(await box())!, (await list.boundingBox())!];
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
  await item(page, '1W').click();
  expect(await shown(page)).toBe('1W');
});

test('interval-menu in a frame: a press on the page around it closes the list and keeps the focus', async ({
  page,
}) => {
  const frame = await openFrame(page);
  const url = await serve(page, sampleOf('intervalMenu'));
  await frame.evaluate(async (url) => {
    const { intervalMenu } = await import(url);
    window.chart = window.harness.mount({ chart: { modules: [intervalMenu()] } });
  }, url);
  await frame.getByRole('button', { name: /^Interval: / }).click();
  const listed = frame.getByRole('button', { name: '1h', exact: true });
  await expect(listed).toBeVisible();
  await page.getByLabel('Outside').click();
  await expect(listed).toBeHidden();
  await expect(page.getByLabel('Outside')).toBeFocused();
});

test('interval-menu: another symbol closes it with the focus on its button, and nothing stays when the module leaves', async ({
  page,
}) => {
  await trackActive(page);
  await mountSample(page, 'intervalMenu');
  const listeners = () => page.evaluate(() => window.active.size);
  const closed = await listeners();
  await menu(page).click();
  expect(await listeners()).toBeGreaterThan(closed);
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(item(page, '1h')).toBeHidden();
  await expect(menu(page)).toBeFocused();
  // Nothing to choose from while the symbol loads.
  await page.evaluate(() => {
    window.chart.feed.resolveSymbol = () => new Promise(() => {});
    window.chart.chart.update({ symbol: 'TSLA' });
  });
  await menu(page).click();
  await expect(item(page, '1h')).toBeHidden();

  await mountSample(page, 'intervalMenu');
  await menu(page).click();
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  await expect(page.locator('[role=group]')).toBeFocused();
  expect(await listeners()).toBe(closed);

  // The focus can be somewhere else by then, for example in another window.
  await mountSample(page, 'intervalMenu');
  await menu(page).click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  await expect(page.locator('[data-part=top-row]')).toHaveCount(0);
  expect(await listeners()).toBe(closed);
});

test('notes: each symbol has its own, beside the chart and below it', async ({ page }) => {
  await mountSample(page, 'notes');
  const field = (symbol: string) => page.getByRole('textbox', { name: `Notes about ${symbol}`, exact: true });
  const size = async () => {
    const { width, height } = (await page.getByRole('textbox').boundingBox())!;
    return [width, height];
  };
  expect(await size()).toEqual([240, 500]);
  await field('AAPL').fill('Split in June');
  await page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' }));
  await expect(field('MSFT')).toHaveValue('');
  await page.evaluate(() => window.chart.chart.update({ symbol: 'AAPL' }));
  await expect(field('AAPL')).toHaveValue('Split in June');
  await page.evaluate(() => void (window.chart.box.style.width = '390px'));
  await nextFrame(page);
  expect(await size()).toEqual([390, 120]);
  expect(await errors(page)).toEqual([]);
});

test('probe: a test finds the lines of the example in the picture, and its row in the legend', async ({ page }) => {
  await open(page);
  const url = await serve(page, sampleOf('probe'));
  const [high, low] = await page.evaluate(async (url) => {
    const { probe } = await import(url);
    const { harness } = window;
    window.chart = harness.mount({ chart: { modules: [harness.highLow(), probe()] } });
    const bars = harness.generateBars(120, { step: 86_400_000 }).slice(-20);
    return [Math.max(...bars.map((bar) => bar.high)), Math.min(...bars.map((bar) => bar.low))];
  }, url);
  await expectCandles(page);
  const row = page.locator('[data-part=legend-row]');
  await expect(row).toHaveText(`High/Low 20 ${high!.toFixed(2)} ${low!.toFixed(2)}`, { useInnerText: true });
  const color = await page.evaluate((high) => {
    const { chart, canvas } = window.chart;
    const { frame } = (chart.modules as unknown as { probe: { frame: { width: number; y(price: number): number } } })
      .probe;
    const base = canvas('base');
    const scale = base.width / base.clientWidth;
    return window.harness.pixel(base, (frame.width - 2) * scale, Math.round(frame.y(high) * scale)).slice(0, 3);
  }, high!);
  expect(color).toEqual([0, 0, 255]); // the crosshair color of this page
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('interval-menu with a finger', async ({ page }) => {
    await mountSample(page, 'intervalMenu');
    await menu(page).tap();
    const { height } = (await item(page, '1h').boundingBox())!;
    expect(height).toBeGreaterThanOrEqual(36);
    await item(page, '1h').tap();
    expect(await shown(page)).toBe('1h');
    await menu(page).tap();
    await expect(item(page, '1D')).toBeVisible();
    await page.touchscreen.tap(400, 400);
    await expect(item(page, '1D')).toBeHidden();
  });
});
