// The legend next to the labels on the axes: no number that is seen has lost digits, and none is printed over another one.
import { expect, test, type Page } from '@playwright/test';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import type { ChartOptions } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { control, expectCandles, nextFrame, open } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

interface Box {
  text: string;
  left: number;
  right: number;
  top: number; // of the digits
  bottom: number;
}

interface Seen {
  size: string;
  plot: number; // width
  labels: Box[]; // on the axes
  names: Box[]; // words of the legend with the symbol
  prices: Box[]; // words of the legend with prices
  widest: number; // of all these words, also of those that are not there
  behind: Box[]; // what is opaque: the marks, and the backgrounds
  marks: { text: string; lines: number; needs: number }[];
}

interface Setup extends Omit<MountOptions, 'chart'> {
  chart?: Partial<ChartOptions>;
  currency?: [locale: string, currency: string];
  stale?: boolean;
  failed?: boolean;
  polish?: boolean;
  rows?: boolean;
}

async function show(
  page: Page,
  { currency, stale, failed, polish, rows, priceOffset = 47_000, ...options }: Setup,
): Promise<void> {
  await page.addInitScript(() => {
    const labels: Box[] = [];
    Object.assign(window, { labels });
    const { fillText, clearRect } = CanvasRenderingContext2D.prototype;
    Object.assign(CanvasRenderingContext2D.prototype, {
      clearRect(this: CanvasRenderingContext2D, ...area: Parameters<typeof clearRect>) {
        if (this.canvas.dataset.layer === 'overlay') {
          labels.length = 0;
        }
        clearRect.apply(this, area);
      },
      fillText(this: CanvasRenderingContext2D, text: string, x: number, y: number) {
        const { width } = this.measureText(text);
        const left = this.textAlign === 'center' ? x - width / 2 : x;
        labels.push({ text, left, right: left + width, top: y - 4, bottom: y + 4 });
        fillText.call(this, text, x, y);
      },
    });
  });
  await open(page);
  await page.evaluate(
    ({ options, currency, failed, polish, rows, priceOffset }) => {
      const { mount, study, theme, colors, language, pl } = window.harness;
      const [locale, code] = currency ?? [];
      const money = code && new Intl.NumberFormat(locale, { style: 'currency', currency: code });
      const priceAxis = {
        ...options.chart?.priceAxis,
        ...(money && { format: (price: number) => money.format(price) }),
      };
      const modules = [
        ...(polish ? [language(pl)] : []),
        ...(rows ? [study('main')] : []),
        ...(failed ? [theme({ ...colors, up: 'nope' })] : []),
      ];
      window.chart = mount({ ...options, priceOffset, chart: { ...options.chart, priceAxis, modules } });
    },
    { options, currency, failed, polish, rows, priceOffset },
  );
  await expectCandles(page);
  // The newest bar again, as a feed does after subscribing.
  await page.evaluate((shift) => {
    const { time, open, high, low, close } = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ time, open: open + shift, high: high + shift, low: low + shift, close: close + shift });
  }, priceOffset);
  if (stale) {
    await page.evaluate(() => window.chart.feed.disconnect());
  }
  await nextFrame(page);
}

async function look(page: Page, width: number, height: number): Promise<Seen> {
  return page.evaluate(
    async ([width, height]) => {
      const { box, chart } = window.chart;
      Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
      // The size arrives in one frame, and what the marks cover is known in the one after it.
      for (let i = 0; i < 4; i++) {
        await new Promise(requestAnimationFrame);
      }
      const root = box.querySelector('[role=group]')!;
      const origin = root.getBoundingClientRect();
      const part = (name: string) => [...box.querySelectorAll<HTMLElement>(`[data-part=${name}]`)];
      const isSeen = (element: HTMLElement) =>
        element.textContent !== '' && getComputedStyle(element).visibility === 'visible';
      /** What can be seen of a rectangle of the page, in the coordinates of the chart. */
      const seen = (element: HTMLElement, rect: DOMRect, text: string, inset: number): Box[] => {
        let [top, bottom] = [rect.top + inset, rect.bottom - inset];
        for (let each: HTMLElement | null = element; each && each !== box; each = each.parentElement) {
          if (getComputedStyle(each).overflowY === 'visible') {
            continue;
          }
          const cut = each.getBoundingClientRect();
          [top, bottom] = [Math.max(top, cut.top), Math.min(bottom, cut.bottom)];
        }
        if (bottom - top < 2) {
          return [];
        }
        return [
          {
            text,
            left: rect.left - origin.left,
            right: rect.right - origin.left,
            top: top - origin.top,
            bottom: bottom - origin.top,
          },
        ];
      };
      /** The pieces of a text that are never wrapped. */
      const pieces = (element: HTMLElement) => {
        // A number has an element of its own inside of its piece.
        const place = (index: number) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          let left = index;
          while (walker.nextNode()) {
            const { length } = walker.currentNode as Text;
            if (left <= length) {
              return [walker.currentNode, left] as const;
            }
            left -= length;
          }
          throw new Error(`No text at ${index}`);
        };
        return [...element.textContent!.matchAll(/[^ ]+/g)].map(({ 0: word, index }) => {
          const range = document.createRange();
          range.setStart(...place(index));
          range.setEnd(...place(index + word.length));
          return { word, range };
        });
      };
      const words = (element: HTMLElement) => {
        if (!isSeen(element)) {
          return [];
        }
        return pieces(element).flatMap(({ word, range }) => {
          const { left, right, top, bottom } = range.getBoundingClientRect();
          // Its letters can have several boxes, all of them on one line.
          return seen(element, new DOMRect(left, top, right - left, bottom - top), word, 3);
        });
      };
      const widthOf = ({ range }: { range: Range }) => {
        const element = document.createElement('span');
        element.style.position = 'absolute';
        element.append(range.cloneContents());
        root.append(element);
        const { width } = element.getBoundingClientRect();
        element.remove();
        return width;
      };
      const [legend] = part('legend');
      const [about, sign, prices] = legend!.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
      const messages = part('legend-row').filter((row) => /: (error|błąd)$/.test(row.textContent!));
      const marks = [...part('stale'), ...messages].filter(isSeen);
      const all = [legend!.parentElement!, legend!, ...part('stale'), ...part('legend-row')];
      const isOpaque = (element: HTMLElement) => !/^rgba\(.*, 0\)$/.test(getComputedStyle(element).backgroundColor);
      const { layout } = (chart as unknown as { picture: { layout: FrameLayout } }).picture;
      return {
        size: `${width} x ${height}`,
        plot: layout.width,
        labels: [...(window as unknown as { labels: Box[] }).labels],
        names: [about, sign].flatMap(words),
        prices: words(prices),
        widest: Math.max(...pieces(prices).map(widthOf)),
        behind: all
          .filter((element) => isSeen(element) && isOpaque(element))
          .flatMap((element) => seen(element, element.getBoundingClientRect(), element.textContent!, 0)),
        marks: marks.map((mark) => {
          const { width: before } = mark.getBoundingClientRect();
          const lines = Math.round(mark.getBoundingClientRect().height / 22);
          const { style } = mark;
          const old = style.cssText;
          Object.assign(style, { whiteSpace: 'nowrap', width: 'max-content', maxWidth: 'none', flex: 'none' });
          const { width: natural } = mark.getBoundingClientRect();
          style.cssText = old;
          return { text: `${mark.textContent} ${Math.round(before)}`, lines, needs: natural };
        }),
      };
    },
    [width, height] as const,
  );
}

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

const touches = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** Whether only a part of `label` can be read. */
const hidesPart = (box: Box, label: Box) =>
  touches(box, label) &&
  !(box.left <= label.left && box.right >= label.right && box.top <= label.top && box.bottom >= label.bottom);

const EURO = ['de-DE', 'EUR'] as [string, string];
const background = { legend: { background: 0.8 } };
const plain = { legend: { background: 0 } };

for (const [title, setup] of Object.entries<Setup>({
  'prices of the page': { currency: EURO },
  'prices of the page and a background': { currency: EURO, chart: background },
  'long prices and a background': { chart: background, priceOffset: 1_234_500 },
  'an axis without a least width and a background': { chart: { ...background, priceAxis: { minWidth: 0 } } },
})) {
  test(`${title}: the legend does not reach the axis`, async ({ page }) => {
    await show(page, { ...setup, rows: true });
    const wrong: string[] = [];
    for (const width of range(100, 520, 12)) {
      const { size, plot, prices, names, behind, labels } = await look(page, width, 300);
      for (const box of [...prices, ...behind]) {
        if (box.right > plot + 0.5) {
          wrong.push(`${size}: ${box.text} to ${box.right}, plot ${plot}`);
        }
      }
      for (const box of [...prices, ...names]) {
        for (const label of labels) {
          if (touches(box, label)) {
            wrong.push(`${size}: ${box.text} over ${label.text}`);
          }
        }
      }
      if (width > 200 && !prices.length) {
        wrong.push(`${size}: no prices`);
      }
    }
    expect(wrong).toEqual([]);
  });
}

for (const [title, setup] of Object.entries<Setup>({
  'usual prices': {},
  'long prices': { priceOffset: 1_234_500 },
  'long prices without a background': { chart: plain, priceOffset: 1_234_500 },
  'prices of the page': { priceOffset: 190_000, currency: ['pl-PL', 'PLN'] },
  'prices of the page without an axis': {
    priceOffset: 190_000,
    currency: ['pl-PL', 'PLN'],
    chart: { legend: { symbol: false } },
  },
})) {
  test(`${title}: on a narrow chart a price is whole or not there`, async ({ page }) => {
    await show(page, setup);
    if (title.endsWith('without an axis')) {
      await page.evaluate(() => window.chart.chart.update({ priceAxis: false }));
    }
    const wrong: string[] = [];
    let whole = 0;
    for (const width of range(40, 220, 5)) {
      const { size, prices, names, labels } = await look(page, width, 300);
      for (const box of [...prices, ...labels]) {
        if (box.left < -0.5 || box.right > width + 0.5) {
          wrong.push(`${size}: ${box.text} from ${box.left} to ${box.right}`);
        }
      }
      whole += prices.length;
      if (setup.chart?.legend === undefined && !names.length) {
        wrong.push(`${size}: no symbol`);
      }
    }
    expect(wrong).toEqual([]);
    expect(whole).toBeGreaterThan(10);
  });
}

for (const name of ['BINANCE:BTCUSDT.PERP', 'AAPL261218C00200000']) {
  test(`${name}: a symbol that is wider than the plot takes no price away that has room`, async ({ page }) => {
    test.slow();
    const looks: Record<string, Setup> = {
      'no background': { chart: plain },
      'a background': { chart: background },
      'prices of the page': { currency: EURO },
      'a background, not live': { chart: background, stale: true },
    };
    const wrong: string[] = [];
    let [whole, none] = [0, 0];
    for (const [title, setup] of Object.entries(looks)) {
      await show(page, { ...setup, info: { name }, priceOffset: 0 });
      // Closer together than two spaces are wide, which must not count.
      for (const width of range(80, 240, 4)) {
        const { size, plot, prices, names, behind, labels, widest } = await look(page, width, 300);
        const room = plot - 12;
        // Too close to tell.
        if (Math.abs(widest - room) < 1) {
          continue;
        }
        const wanted = widest < room ? 4 : 0;
        if (prices.length !== wanted) {
          wrong.push(`${title}, ${size}: ${prices.length} prices, not ${wanted}`);
        }
        if (!names.length) {
          wrong.push(`${title}, ${size}: no symbol`);
        }
        for (const { text, right } of prices) {
          if (right > room + 12.5) {
            wrong.push(`${title}, ${size}: ${text} to ${right}, plot ${plot}`);
          }
        }
        for (const box of behind) {
          for (const label of labels) {
            if (hidesPart(box, label)) {
              wrong.push(`${title}, ${size}: ${box.text} hides a part of ${label.text}`);
            }
          }
        }
        if (wanted) {
          whole++;
        } else {
          none++;
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(whole).toBeGreaterThan(40);
    expect(none).toBeGreaterThan(5);
  });
}

test('a chart in a page that is scaled shows the same lines', async ({ page }) => {
  await show(page, { info: { name: 'BINANCE:BTCUSDT.PERP' }, chart: background, priceOffset: 0 });
  const heights = (transform: string) =>
    page.evaluate(async (transform) => {
      const { box } = window.chart;
      const legend = box.querySelector<HTMLElement>('[data-part=legend]')!;
      const heights: number[] = [];
      for (let width = 100; width <= 220; width += 10) {
        Object.assign(box.style, { transform, width: `${width}px`, height: '300px' });
        for (let i = 0; i < 2; i++) {
          await new Promise(requestAnimationFrame);
        }
        heights.push(legend.offsetHeight);
      }
      return heights;
    }, transform);
  const usual = await heights('');
  expect(new Set(usual).size).toBeGreaterThan(1);
  expect(await heights('translate(50px, 50px) scale(0.5)')).toEqual(usual);
  expect(await heights('scale(2)')).toEqual(usual);
  // The start of an animation: nothing can be measured, so no price is shown that may not fit.
  const hidden = await heights('scale(0)');
  expect(hidden.filter((height, i) => height > usual[i]!)).toEqual([]);
});

test('"Not live" behind the prices hides no part of a label, whatever bar the crosshair is on', async ({ page }) => {
  test.slow();
  // As the default theme, whose digits are not all as wide in most systems.
  const theme = {
    background: '#000000',
    grid: '#404040',
    text: '#ffffff',
    up: '#00ff00',
    down: '#ff0000',
    crosshair: '#0000ff',
    fontFamily: 'system-ui, sans-serif',
  };
  const pages = [
    generateBars(120, { step: 86_400_000 }).map(({ time }, i) => {
      const price = i < 110 ? 1_111_111.11 : 1_111_188.88;
      return { time, open: price, high: price, low: price, close: price };
    }),
  ];
  // Without a margin there is a price next to the first line of the legend.
  await show(page, { theme, pages, priceOffset: 1_111_050, stale: true, chart: { priceAxis: { margin: 0 } } });
  const pointAt = (kind: 'narrow' | 'wide', plot: number) =>
    control(page, 'setCrosshair', { x: plot - (kind === 'wide' ? 80 : 160), y: 150 });
  const { plot } = await look(page, 800, 300);
  await pointAt('wide', plot);
  const mark = (await look(page, 800, 300)).behind.find(({ text }) => text === 'Not live')!;
  // The mark just fits into the line then, and lies over the axis.
  const width = Math.ceil(mark.right) + 65;
  const wrong: string[] = [];
  for (const height of range(190, 230, 5)) {
    for (const [from, to] of [
      ['narrow', 'wide'],
      ['wide', 'narrow'],
    ] as const) {
      const { plot } = await look(page, width, height);
      await pointAt(from, plot);
      await pointAt(to, plot);
      const { size, labels, behind } = await look(page, width, height);
      for (const box of behind) {
        for (const label of labels) {
          if (hidesPart(box, label)) {
            wrong.push(`${size}, ${to}: ${box.text} hides a part of ${label.text}`);
          }
        }
      }
      // Measured anew, because the size is another one.
      await look(page, width, height + 200);
      const anew = (await look(page, width, height)).labels;
      if (anew.length !== labels.length) {
        wrong.push(`${size}, ${to}: ${labels.length} labels, not ${anew.length}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

for (const polish of [false, true]) {
  test(`${polish ? 'Polish' : 'English'} marks on a narrow chart are in one line, hide no part of a label, and widen nothing else`, async ({
    page,
  }) => {
    test.slow();
    await show(page, { stale: true, failed: true, polish });
    const wrong: string[] = [];
    let labelled = 0;
    for (const height of [44, 60, 90, 200, 300]) {
      for (const width of range(60, 200, 7)) {
        const { size, marks, behind, labels, names, prices } = await look(page, width, height);
        if (marks.length !== 2) {
          wrong.push(`${size}: ${marks.length} marks`);
        }
        for (const { text, lines, needs } of marks) {
          if (lines > 1 && needs <= width - 16) {
            wrong.push(`${size}: ${text} in ${lines} lines`);
          }
        }
        for (const box of behind) {
          for (const label of labels) {
            if (hidesPart(box, label)) {
              wrong.push(`${size}: ${box.text} hides a part of ${label.text}`);
            }
          }
        }
        // The rest still wraps in front of the axis. At the left there may be a word that is wider than that.
        for (const { text, left, right } of [...names, ...prices]) {
          if (left > 13 && right > width - 56) {
            wrong.push(`${size}: ${text} from ${left} to ${right}`);
          }
        }
        labelled += labels.length;
      }
    }
    expect(wrong).toEqual([]);
    expect(labelled).toBeGreaterThan(150);
  });
}

test('on a low chart the prices are not printed over the labels of the time axis', async ({ page }) => {
  test.slow();
  await show(page, {});
  const wrong: string[] = [];
  const check = async (width: number, height: number) => {
    const { size, prices, names, labels, plot } = await look(page, width, height);
    const times = labels.filter(({ left }) => left < plot);
    for (const box of [...prices, ...names]) {
      for (const label of times) {
        if (touches(box, label)) {
          wrong.push(`${size}: ${box.text} over ${label.text}`);
        }
      }
    }
    return prices.length + names.length;
  };
  for (const stale of [false, true]) {
    if (stale) {
      await page.evaluate(() => window.chart.feed.disconnect());
    }
    for (const height of range(42, 130, 4)) {
      await check(320, height);
    }
    for (const width of range(130, 280, 10)) {
      await check(width, 90);
    }
    // One line has room above the time axis.
    expect(await check(320, stale ? 90 : 50)).toBeGreaterThan(0);
  }
  expect(wrong).toEqual([]);
});

for (const [title, { tickSize, scale, low }] of Object.entries({
  'a coin for 0.00001': { tickSize: 1e-8, scale: 1e-7, low: 400 },
  'a currency pair': { tickSize: 0.00001, scale: 0.01, low: 340 },
  'a stock for a million': { tickSize: 0.01, scale: 10_000, low: 360 },
})) {
  test(`${title}: the row in the pane of an indicator does not reach the axis, unless there is no room for it otherwise`, async ({
    page,
  }) => {
    const round = (price: number) => Number((Math.round((price * scale) / tickSize) * tickSize).toFixed(8));
    const bars = generateBars(300, { step: 86_400_000 }).map(({ time, volume, open, high, low, close }) => ({
      time,
      volume,
      open: round(open),
      high: round(high),
      low: round(low),
      close: round(close),
    }));
    await show(page, { pages: [bars], info: { tickSize } });
    await page.evaluate(() => {
      const { indicators, macd } = window.harness;
      window.chart.chart.update({ modules: [indicators({ available: [macd], initial: [{ id: 'macd' }] })] });
    });
    const values = () =>
      page.evaluate(() => {
        const { left } = window.chart.box.getBoundingClientRect();
        const values = [...window.chart.box.querySelectorAll('[data-part=legend-row] > span > span')];
        const seen = values.filter((value) => getComputedStyle(value).visibility === 'visible');
        return seen.map((value) => [value.textContent!, value.getBoundingClientRect().right - left] as const);
      });
    const wrong: string[] = [];
    for (const width of range(260, 440, 4)) {
      // So high that the pane has room for every line of the row.
      const { size, plot } = await look(page, width, 720);
      const ends = await values();
      for (const [text, right] of ends) {
        if (right > plot) {
          wrong.push(`${size}: ${text} to ${right}, plot ${plot}`);
        }
      }
      if (ends.length !== 3) {
        wrong.push(`${size}: ${ends.length} values`);
      }
    }
    expect(wrong).toEqual([]);
    // Here the pane has no room for one line more. A number over the axis is better than a row that is hidden. At which width
    // that happens depends on the font.
    const over: number[] = [];
    for (const width of range(low, low + 120, 4)) {
      const { plot } = await look(page, width, 340);
      const ends = await values();
      if (ends.length === 3 && ends.some(([, right]) => right > plot)) {
        over.push(width);
      }
    }
    expect(over).not.toEqual([]);
  });
}
