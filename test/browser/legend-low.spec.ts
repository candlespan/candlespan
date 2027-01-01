// Charts that are too low or too narrow for their legend: what must be read is whole, and what is cut is not there.
import { expect, test, type Page } from '@playwright/test';
import { confirmLive, expectCandles, mount, nextFrame } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Seen {
  size: string;
  marks: { text: string; visible: number }[]; // the mark for old prices and the message of a failed module
  halves: string[]; // lines of text that are cut
  overlaps: string[];
  prices: number; // lines
}

/** Every line of text in the legend as it can be seen in a chart of this size. */
async function look(page: Page, width: number, height: number): Promise<Seen> {
  await page.evaluate(
    ([width, height]) => Object.assign(window.chart.box.style, { width: `${width}px`, height: `${height}px` }),
    [width, height],
  );
  await nextFrame(page);
  return page.evaluate(async (size) => {
    const { box } = window.chart;
    const root = box.querySelector('[role=group]')!;
    const all = [
      ...box.querySelectorAll<HTMLElement>(
        '[data-part=legend], [data-part=stale], [data-part=legend-more], [data-part=legend-row]',
      ),
    ];
    const isSeen = ({ visibility, clipPath }: CSSStyleDeclaration) => visibility === 'visible' && clipPath === 'none';
    const parts = all.filter((part) => part.textContent && isSeen(getComputedStyle(part)));
    /** The height in which something can be seen, inside of everything that cuts it. */
    const window_ = (part: HTMLElement) => {
      let [top, bottom] = [-Infinity, Infinity];
      for (let each: HTMLElement | null = part; each && each !== box; each = each.parentElement) {
        const { overflowY } = getComputedStyle(each);
        if (overflowY === 'visible') {
          continue;
        }
        const rect = each.getBoundingClientRect();
        [top, bottom] = [Math.max(top, rect.top), Math.min(bottom, rect.bottom)];
      }
      return [top, bottom] as const;
    };
    const lines = parts.flatMap((part) => {
      const [top, bottom] = window_(part);
      const range = document.createRange();
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      const texts: DOMRect[] = [];
      while (walker.nextNode()) {
        range.selectNodeContents(walker.currentNode);
        texts.push(...[...range.getClientRects()].filter((rect) => rect.width));
      }
      // The line around the letters, which are lower than it.
      return texts.map((rect) => ({
        part,
        rect,
        cut: rect.top < top - 1 || rect.bottom > bottom + 1,
        gone: rect.top >= bottom - 1 || rect.bottom <= top + 1,
      }));
    });
    const shown = lines.filter(({ gone }) => !gone);
    const name = ({ part, rect }: (typeof lines)[number]) =>
      `${part.dataset.part} ${part.textContent!.slice(0, 12)} at ${Math.round(rect.top - root.getBoundingClientRect().top)}`;
    const overlaps = shown.flatMap((a, i) =>
      shown
        .slice(i + 1)
        .filter((b) => a.part !== b.part)
        .filter(({ rect: b }) => {
          const across = Math.min(a.rect.right, b.right) - Math.max(a.rect.left, b.left);
          return across > 1 && Math.min(a.rect.bottom, b.bottom) - Math.max(a.rect.top, b.top) > 1;
        })
        .map((b) => `${name(a)} / ${name(b)}`),
    );
    const isMark = (part: HTMLElement) => part.dataset.part === 'stale' || part.textContent!.endsWith(': error');
    const marks = parts.filter(isMark);
    // Knows what everything around them cuts off.
    const seen = await new Promise<IntersectionObserverEntry[]>((resolve) => {
      if (!marks.length) {
        return resolve([]);
      }
      const observer = new IntersectionObserver(resolve);
      for (const mark of marks) {
        observer.observe(mark);
      }
    });
    return {
      size,
      marks: seen.map(({ target, intersectionRatio }) => ({
        text: target.textContent!,
        visible: Math.round(intersectionRatio * 100) / 100,
      })),
      halves: shown.filter(({ cut }) => cut).map(name),
      overlaps,
      prices: shown.filter(({ part }) => part.dataset.part === 'legend').length,
    };
  }, `${width} x ${height}`);
}

const SIZES = [360, 260, 150, 120].flatMap((width) =>
  [52, 56, 60, 64, 77, 90, 110, 133, 160, 200, 230, 260, 300].map((height) => [width, height] as const),
);

for (const [title, studies, failing] of [
  ['without modules', [], false],
  ['with rows', ['main', 'main2', 'own'], false],
  ['with a failed module', [], true],
  ['with rows and a failed module', ['main', 'own', 'own2'], true],
] as const) {
  test(`${title}: "Not live" and an error are whole, every other line is whole or not there`, async ({ page }) => {
    test.slow();
    await mount(page, { width: 400, height: 300, chart: { modules: [] } });
    await expectCandles(page);
    await page.evaluate(
      ({ studies, failing }) => {
        const { study, theme, colors } = window.harness;
        const failed = failing ? [theme({ ...colors, up: 'nope' })] : [];
        const modules = studies.map((name) => study(name, { own: name.startsWith('own') }));
        window.chart.chart.update({ modules: [...modules, ...failed] });
        window.chart.feed.disconnect();
      },
      { studies: [...studies], failing },
    );
    const wrong: Seen[] = [];
    for (const [width, height] of SIZES) {
      const seen = await look(page, width, height);
      const marks = seen.marks.filter(({ visible }) => visible === 1).length;
      // Two marks below each other need 50 px, and below that is the edge of the chart. The highest one has room for prices.
      const all = marks === (failing ? 2 : 1) && (height < 200 || seen.prices > 0);
      if (!all || seen.halves.length || seen.overlaps.length) {
        wrong.push(seen);
      }
    }
    expect(wrong).toEqual([]);
    expect(await errors(page)).toHaveLength(failing ? 1 : 0);
  });
}

test('the prices of a live chart do not make the browser lay out the page in every frame', async ({ page }) => {
  await mount(page, { width: 400, height: 300 });
  await expectCandles(page);
  await confirmLive(page);
  const measured = (width: number, height: number, above = 0.01) =>
    page.evaluate(
      async ([width, height, above]) => {
        const { box, feed } = window.chart;
        Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
        const frame = async () => {
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        };
        await frame();
        const { prototype } = HTMLElement;
        const original = Object.getOwnPropertyDescriptor(prototype, 'offsetHeight')!;
        let reads = 0;
        Object.defineProperty(prototype, 'offsetHeight', {
          configurable: true,
          get(this: HTMLElement) {
            if (box.contains(this)) {
              reads++;
            }
            return original.get!.call(this);
          },
        });
        const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
        feed.emit({ ...last, close: last.close + above });
        await frame();
        Object.defineProperty(prototype, 'offsetHeight', original);
        return reads;
      },
      [width, height, above] as const,
    );
  expect(await measured(400, 300)).toBe(0);
  // Above the open, below it and above it again: the sign turns.
  for (const above of [0.1, -0.1, 0.1]) {
    expect(await measured(400, 300, above)).toBe(0);
  }
  // Of a watchlist with a chart in every cell.
  expect(await measured(320, 160)).toBe(0);
  // A low one has to know whether its legend fits.
  expect(await measured(400, 60)).toBeGreaterThan(0);
});

test('a live price with wider digits fits as if the chart had just been made', async ({ page }) => {
  test.slow();
  await mount(page, { width: 400, height: 300 });
  await expectCandles(page);
  await confirmLive(page);
  const wrong = await page.evaluate(async () => {
    const { box, feed } = window.chart;
    const legend = box.querySelector<HTMLElement>('[data-part=legend]')!;
    const { time } = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    const frames = async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    const resize = async (width: number, height: number) => {
      Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
      await frames();
    };
    const price = async (all: number) => {
      feed.emit({ time, open: all, high: all, low: all, close: all });
      await frames();
    };
    const look = () => [legend.style.cssText, legend.parentElement!.style.cssText, legend.offsetHeight].join(' | ');
    const wrong: string[] = [];
    const range = (from: number, to: number, step: number) =>
      Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
    const low = range(90, 330, 30).flatMap((width) => range(60, 160, 20).map((height) => [width, height] as const));
    // Where a price of narrow digits just fits.
    const narrow = range(48, 66, 2).map((width) => [width, 300] as const);
    for (const [width, height] of [...low, ...narrow]) {
      await price(111.11);
      await resize(width, height);
      await price(888.88);
      const after = look();
      // Another size is measured anew in any case.
      await resize(width, height + 200);
      await resize(width, height);
      if (after !== look()) {
        wrong.push(`${width} x ${height}: ${after} instead of ${look()}`);
      }
    }
    return wrong;
  });
  expect(wrong).toEqual([]);
});

test('at no width does the sign of the bar, or the last price, wrap alone', async ({ page }) => {
  await mount(page, { width: 700, height: 300 });
  await expectCandles(page);
  const wrong = await page.evaluate(async () => {
    const { box } = window.chart;
    const [about, sign, prices] = box.querySelector('[data-part=legend]')!.children as unknown as [
      Element,
      Element,
      Element,
    ];
    const linesOf = (...parts: (Element | Range)[]) => {
      // Firefox ends a range with an empty rectangle.
      const rects = parts.flatMap((part) => [...part.getClientRects()]).filter(({ height }) => height > 0);
      const tops = rects.map(({ top }) => top).sort((a, b) => a - b);
      // In some fonts bold text is a pixel higher than the rest of its line.
      return tops.filter((top, i) => !i || top - tops[i - 1]! > 6).length;
    };
    const wrong: string[] = [];
    for (let width = 260; width <= 700; width += 2) {
      box.style.width = `${width}px`;
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
      const isWords = prices.textContent!.startsWith('Open');
      const text = document.createRange();
      text.selectNodeContents(prices);
      if (linesOf(about, sign) > 1) {
        wrong.push(`${width}: ${about.textContent}`);
      }
      if (isWords && linesOf(text) > 1) {
        wrong.push(`${width}: ${prices.textContent}`);
      }
    }
    return wrong;
  });
  expect(wrong).toEqual([]);
});

test('a chart that grows again looks as one that never was low', async ({ page }) => {
  await mount(page, { width: 260, height: 300 });
  await expectCandles(page);
  await page.evaluate(() => {
    const { study } = window.harness;
    window.chart.chart.update({ modules: [study('main'), study('own', { own: true })] });
    window.chart.feed.disconnect();
  });
  await nextFrame(page);
  const header = () =>
    page.locator('[data-part=legend]').evaluate((legend) => legend.parentElement!.getAttribute('style'));
  const places = () =>
    page.evaluate(() =>
      [...window.chart.box.querySelectorAll('[data-part=legend], [data-part=stale], [data-part=legend-row]')].map(
        (part) => JSON.stringify(part.getBoundingClientRect()),
      ),
    );
  const before = [await places(), await header()];
  await look(page, 260, 60);
  expect(await places()).not.toEqual(before[0]);
  await look(page, 260, 300);
  expect([await places(), await header()]).toEqual(before);
});

test('with room for everything the mark and the error share the first line, and the prices come below', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { theme, colors } = window.harness;
    window.chart.chart.update({ modules: [theme({ ...colors, up: 'nope' })] });
    window.chart.feed.disconnect();
  });
  await nextFrame(page);
  const [mark, error, prices] = await page.evaluate(() =>
    ['stale', 'legend-row', 'legend'].map((part) => {
      const { left, right, top, bottom } = window.chart.box
        .querySelector(`[data-part=${part}]`)!
        .getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
  expect(error!.left).toBeGreaterThan(mark!.right);
  expect(error!.top).toBeLessThan(mark!.bottom);
  expect(prices!.top).toBeGreaterThanOrEqual(error!.bottom);
  expect(prices!.left).toBe(mark!.left);
});

test('a pane whose rows would lie under a message of the main pane does not show them', async ({ page }) => {
  await mount(page, { width: 150, height: 150, chart: { panes: { height: 0.6, maxHeight: 0.6 } } });
  await expectCandles(page);
  await page.evaluate(() => {
    const { study } = window.harness;
    const bad = ['one', 'two', 'three'].map((name) =>
      study(name, {
        attach: () => {
          throw new Error('boom');
        },
      }),
    );
    window.chart.chart.update({ modules: [study('own', { own: true }), ...bad] });
    window.chart.feed.disconnect();
  });
  const seen = await look(page, 150, 150);
  expect(seen.marks.map(({ visible }) => visible)).toEqual([1, 1, 1, 1]);
  expect([seen.overlaps, seen.halves]).toEqual([[], []]);
});
