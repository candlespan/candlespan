// Rows that say what the picture shows. No chart makes one yet, so the legend stands here without a chart.
import { expect, test, type Page } from '@playwright/test';
import type { RowsWithView } from '../../src/controls/legend-view.ts';
import { open } from './chart-setup.ts';

interface Row {
  label: string;
  isPicture?: true;
  layer?: true;
}

interface Shown {
  width: number;
  height: number;
  rows: readonly Row[];
  prices?: string; // '' with legend: false
  stale?: boolean;
}

/** CSS pixels from the top left corner of the chart. */
interface Part {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Seen {
  parts: Part[]; // that can be seen, from the top
  end: number; // of the header, which cuts what goes on below it
  heights: readonly number[];
}

declare global {
  interface Window {
    showLegend(shown: Shown): Seen;
  }
}

const AXIS = 72;
const LINE = 22;
const PRICES = 'ACME · 1D  Open\u00a0100.10  High\u00a0101.90  Low\u00a099.80  Close\u00a0101.24';
const LOG: Row = { label: 'Log', isPicture: true };
const HEIKIN: Row = { label: 'Heikin-Ashi', isPicture: true };
const LONG: Row = { label: 'Liniowa: ACME ma cenę 0 lub niższą', isPicture: true };
const ERROR: Row = { label: 'Volume: error' };
const SMA: Row = { label: 'SMA 20', layer: true };

/** A legend as a chart has it, with an axis at the right and another one below, and nothing drawn. */
async function mountLegend(page: Page): Promise<void> {
  await open(page);
  await page.evaluate((axisWidth) => {
    const { createChartDom, LegendRows, legendRows, legendLook, showQuote, resolveConfig, resolveTheme, dark } =
      window.harness;
    const box = document.createElement('div');
    document.body.append(box);
    const palette = resolveTheme(dark);
    const dom = createChartDom(box, () => {});
    dom.applyTheme(palette);
    const legend = new LegendRows(dom);
    const study = { draw() {} };
    const { view } = legendRows(() => null) as RowsWithView;
    window.showLegend = ({ width, height, rows, prices, stale }) => {
      Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
      const [about = '', ...rest] = prices ? prices.split('  ') : [];
      showQuote(dom.legend, { about, direction: null, prices: rest.join('  ') }, dark);
      dom.stale.textContent = stale ? 'Not live' : '';
      dom.stale.style.position = stale ? '' : 'absolute';
      const look = legendLook(resolveConfig(prices ? {} : { legend: false }), palette, { width, height, axisWidth });
      const own = (isPicture?: true) => rows.filter((row) => !row.layer && row.isPicture === isPicture);
      const ofLayers = rows
        .filter(({ layer }) => layer)
        .map(({ label }) => ({ label, values: [], layer: study, view }));
      const paint = { theme: dark, noteLine: palette.controls.border, language: {} };
      legend.show(
        { messages: own(), picture: own(true) },
        [{ top: 0, height: height - 28, rows: ofLayers }],
        look,
        paint,
      );
      const origin = dom.root.getBoundingClientRect();
      const parts = [
        ...box.querySelectorAll<HTMLElement>('[data-part=legend], [data-part=stale], [data-part=legend-row]'),
      ]
        .filter((part) => part.textContent && part.offsetHeight && getComputedStyle(part).visibility !== 'hidden')
        .map((part) => {
          const { left, right, top, bottom } = part.getBoundingClientRect();
          const place = {
            left: left - origin.left,
            right: right - origin.left,
            top: top - origin.top,
            bottom: bottom - origin.top,
          };
          return { text: part.textContent!, ...place };
        })
        .sort((a, b) => a.top - b.top || a.left - b.left);
      return { parts, end: dom.header.getBoundingClientRect().bottom - origin.top, heights: legend.heights };
    };
  }, AXIS);
}

const show = (page: Page, shown: Shown) =>
  page.evaluate((shown) => window.showLegend(shown), { prices: PRICES, ...shown });

const texts = ({ parts }: Seen) => parts.map(({ text }) => text);
const partOf = ({ parts }: Seen, label: string) => parts.find(({ text }) => text.startsWith(label));

test('a note stands under the prices, on its own line, and they do not move', async ({ page }) => {
  await mountLegend(page);
  for (const [width, height] of [
    [1280, 400],
    [390, 300],
  ] as const) {
    for (const around of [[], [SMA], [ERROR], [ERROR, SMA]]) {
      for (const notes of [[LOG], [HEIKIN, LOG]]) {
        const before = await show(page, { width, height, rows: around });
        // Behind the row of the layer, which must not matter.
        const after = await show(page, { width, height, rows: [...around, ...notes] });
        const labels = (rows: Row[]) => rows.map(({ label }) => label);
        const [message, row] = [around.filter(({ layer }) => !layer), around.filter(({ layer }) => layer)];
        expect(texts(after)).toEqual([...labels(message), PRICES, ...labels(notes), ...labels(row)]);
        const prices = partOf(after, 'ACME')!;
        expect(prices).toEqual(partOf(before, 'ACME'));
        const below = after.parts.slice(after.parts.indexOf(prices) + 1);
        expect(below.map(({ top, left }) => [top, left])).toEqual(
          below.map((_, i) => [prices.bottom + i * LINE, prices.left]),
        );
      }
    }
  }
});

test('a long one wraps, and nothing of it is under the axis', async ({ page }) => {
  await mountLegend(page);
  const heights: number[] = [];
  for (const width of [390, 220]) {
    const note = partOf(await show(page, { width, height: 300, rows: [LONG] }), LONG.label)!;
    expect(note.right).toBeLessThanOrEqual(width - AXIS);
    heights.push(note.bottom - note.top);
  }
  expect(heights).toEqual([LINE, 2 * LINE]);
});

test('a chart 72 px high: every note can be read, in front of the prices', async ({ page }) => {
  await mountLegend(page);
  let both = 0;
  const some = [
    [HEIKIN, LOG],
    [HEIKIN, LONG],
    [ERROR, HEIKIN, LOG, SMA],
  ];
  // The higher one has a line for the prices too, but only behind the notes.
  for (const [height, all] of [
    [72, [[LOG], ...some]],
    [96, some],
  ] as const) {
    for (const width of [1280, 390, 220]) {
      for (const rows of all) {
        const seen = await show(page, { width, height, rows });
        const prices = partOf(seen, 'ACME');
        for (const { label } of rows.filter(({ isPicture }) => isPicture)) {
          const note = partOf(seen, label)!;
          expect(note.top).toBeGreaterThanOrEqual(0);
          expect(note.bottom).toBeLessThanOrEqual(Math.min(height, seen.end));
          if (prices) {
            expect(note.bottom).toBeLessThanOrEqual(prices.top);
          }
        }
        if (!prices) {
          continue;
        }
        both++;
        // Whole lines.
        expect((Math.min(prices.bottom, seen.end) - prices.top) % LINE).toBe(0);
      }
    }
  }
  expect(both).toBeGreaterThan(0);
});

test('in front of the prices they are where messages with their texts would be', async ({ page }) => {
  test.slow();
  await mountLegend(page);
  // Beside the axis the last one needs two lines in a chart of 220 px, and over it one.
  const messages = [[], [ERROR], [{ label: 'Moving averages of a friend: error' }]];
  const moved = { yes: 0, no: 0 };
  for (const stale of [false, true]) {
    for (const width of [1280, 390, 220, 150]) {
      for (const height of [44, 60, 70, 80, 100, 130, 160, 200]) {
        for (const [message, last] of messages.flatMap(
          (message) =>
            [
              [message, LOG],
              [message, LONG],
            ] as const,
        )) {
          const about = { width, height, stale };
          const seen = await show(page, { ...about, rows: [...message, HEIKIN, last, SMA] });
          const prices = partOf(seen, 'ACME');
          if (prices && partOf(seen, HEIKIN.label)!.top >= prices.bottom) {
            moved.no++;
            expect(partOf(seen, last.label)!.bottom).toBeLessThanOrEqual(height - 28);
            continue;
          }
          moved.yes++;
          const plain = [HEIKIN, last].map(({ label }) => ({ label }));
          expect(seen, JSON.stringify(about)).toEqual(
            await show(page, { ...about, rows: [...message, ...plain, SMA] }),
          );
        }
      }
    }
  }
  expect(Math.min(moved.yes, moved.no)).toBeGreaterThan(20);
});

test('a chart that gets higher again: they are back under the prices', async ({ page }) => {
  await mountLegend(page);
  const rows = [HEIKIN, LOG, SMA];
  const high = await show(page, { width: 390, height: 300, rows });
  const low = await show(page, { width: 390, height: 60, rows });
  expect(texts(low)[0]).toBe(HEIKIN.label);
  expect(await show(page, { width: 390, height: 300, rows })).toEqual(high);
  expect(texts(high)[0]).toBe(PRICES);
});

test('legend: false: the note alone, in the first line', async ({ page }) => {
  await mountLegend(page);
  const seen = await show(page, { width: 390, height: 300, rows: [LOG], prices: '' });
  expect(seen.parts).toMatchObject([{ text: 'Log', left: 8, top: 6, bottom: 28 }]);
});

test('without a note nothing moves', async ({ page }) => {
  await mountLegend(page);
  // Not where a part ends at the right, because the width of a text depends on the fonts of the machine.
  const places = async (width: number, height: number) => {
    const { parts } = await show(page, { width, height, rows: [ERROR, SMA] });
    return parts.map(({ text, left, top, bottom }) => [text, left, top, bottom]);
  };
  const [message, prices, row] = [
    ['Volume: error', 8, 6, 28],
    [PRICES, 8, 28, 50],
    ['SMA 20', 8, 50, 72],
  ];
  expect(await places(1280, 400)).toEqual([message, prices, row]);
  // Here the prices have lines of their own: two with the fonts of a Mac, and one with those of Linux.
  const [first, wrapped, last] = await places(390, 300);
  const end = wrapped!.at(-1) as number;
  expect([72, 94]).toContain(end);
  expect([first, wrapped, last]).toEqual([message, [PRICES, 8, 28, end], ['SMA 20', 8, end, end + LINE]]);
  expect(await places(390, 60)).toEqual([message]);
});

test('spoken once, and again when it is another text', async ({ page }) => {
  await mountLegend(page);
  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    const region = document.querySelector('[role=group] > [aria-live]:not([data-part])')!;
    new MutationObserver(() => spoken.push(region.textContent!)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  const about = { width: 390, height: 300 };
  await show(page, { ...about, rows: [LOG] });
  expect(await spoken()).toEqual(['Log']);
  for (let i = 0; i < 20; i++) {
    await show(page, { ...about, rows: [LOG], prices: PRICES.replace('101.24', `101.${10 + i}`) });
  }
  // Also not on the way to the front.
  await show(page, { ...about, height: 60, rows: [LOG] });
  expect(await spoken()).toEqual(['Log']);
  await show(page, { ...about, rows: [LONG] });
  expect(await spoken()).toEqual(['Log', LONG.label]);
});

test('heights count it', async ({ page }) => {
  await mountLegend(page);
  const heights = async (rows: Row[]) => (await show(page, { width: 1280, height: 400, rows })).heights[0]!;
  const without = await heights([SMA]);
  expect(await heights([HEIKIN, SMA])).toBe(without + LINE);
  expect(await heights([HEIKIN, LOG, SMA])).toBe(without + 2 * LINE);
  // Messages have one line together.
  expect(await heights([{ label: HEIKIN.label }, { label: LOG.label }, SMA])).toBe(without + LINE);
});
