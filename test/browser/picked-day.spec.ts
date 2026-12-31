// Percentages from the start of a day: the chart loads back to it, says where it is, and the base stays when the chart moves.
import { expect, test, type Page } from '@playwright/test';
import type { Bar } from '../../src/types.ts';
import { control, nextFrame } from './chart-setup.ts';
import { move } from './input-setup.ts';
import { heightOf } from './hits-setup.ts';
import { framesAfter, mountPercent, readFrame } from './percent-setup.ts';
import { daysAt, listen, told } from './scale-setup.ts';

declare global {
  interface Window {
    /** What the chart has said and shown since the last call of `watchLines`, each once: 'percent: % since …'. */
    dayLines: string[];
    days: Bar[]; // 700, one for every day from 2026-01-01 on, in pages of 100
    arrive(): void; // lets the page that waits arrive
  }
}

const DAY = 86_400_000;
const FAR = '2026-02-20'; // on the seventh page
const BACK = '2026-09-08'; // on the fifth

/** The newest of the 700 days on an axis in prices. The older pages are asked for one by one. */
async function mountDays(page: Page, options: Parameters<typeof mountPercent>[1] = {}): Promise<void> {
  await mountPercent(page, { bars: 1, ...options, chart: { view: { barWidth: 20 }, ...options.chart } });
  await page.evaluate(() => {
    window.days = window.harness.generateBars(700, { step: 86_400_000 });
    window.scales.set({});
  });
  await load(page);
}

/** Loads the days anew. After `ready` pages the next one waits for window.arrive. */
async function load(page: Page, changes: { symbol?: string; interval?: '1D' | '1h' } = {}, ready = 7): Promise<void> {
  await page.evaluate(
    ({ changes, ready }) => {
      const { chart, feed } = window.chart;
      const pages = Array.from({ length: 7 }, (_, i) => window.days.slice(600 - 100 * i, 700 - 100 * i));
      const waits = (bars: Bar[]) => new Promise<Bar[]>((resolve) => (window.arrive = () => resolve(bars)));
      feed.pages = pages.map((bars, i) => (i === ready ? waits(bars) : bars));
      feed.calls = [];
      if (Object.keys(changes).length) {
        chart.update(changes);
      } else {
        chart.reload();
      }
    },
    { changes, ready },
  );
  await page.waitForFunction(() => window.chart.feed.calls.includes('subscribe') && window.chart.chart.state.live);
  await settle(page);
}

/** Until no page is on its way any more. */
async function settle(page: Page): Promise<void> {
  for (let i = 0; i < 9; i++) {
    await nextFrame(page);
  }
}

const requests = (page: Page) =>
  page.evaluate(() => window.chart.feed.calls.filter((call) => call.startsWith('bars')).length);

const pick = async (page: Page, since: string | undefined) => {
  await page.evaluate((since) => window.scales.set({ labels: 'percent', since }), since);
  await settle(page);
};

/** Follows every frame from now on. */
const watchLines = (page: Page) =>
  page.evaluate(() => {
    const { chart, box } = window.chart;
    window.dayLines = [];
    const look = () => {
      const line = [...box.querySelectorAll('[data-part=legend-row]')]
        .map((row) => row.firstElementChild!.textContent!.replaceAll('\u00a0', ' '))
        .join('; ');
      const now = `${chart.state.priceLabels}: ${line}`;
      if (window.dayLines.at(-1) !== now) {
        window.dayLines.push(now);
      }
      requestAnimationFrame(look);
    };
    look();
  });
const lines = (page: Page) => page.evaluate(() => window.dayLines);

test('a day four pages back', async ({ page }) => {
  await mountDays(page);
  await watchLines(page);
  expect(await requests(page)).toBe(1);
  await pick(page, BACK);
  expect(await lines(page)).toEqual([
    'price: ',
    'price: Loading back to Sep 8, 2026',
    'percent: % since the close of Sep 7, 2026',
  ]);
  expect(await requests(page)).toBe(5);
});

test('a day that is too far back, until somebody scrolls there', async ({ page }) => {
  await mountDays(page);
  await watchLines(page);
  await pick(page, FAR);
  const first = (await readFrame(page)).first.time;
  const since = new Date(first).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  expect((await lines(page)).slice(1)).toEqual([
    'price: Loading back to Feb 20, 2026',
    `percent: Feb 20, 2026 is too far back for 1D · % since the close of ${since}`,
  ]);
  expect(await requests(page)).toBe(6);
  await control(page, 'panBy', 1e6, 0);
  await settle(page);
  expect((await readFrame(page)).rows).toEqual(['% since the close of Feb 19, 2026']);
});

test('a base that stays, wherever the chart is scrolled', async ({ page }) => {
  await mountDays(page);
  await pick(page, '2027-10-20');
  const seen = await framesAfter(page, [null, { pan: 1 }, { pan: 10 }, { pan: 30 }, { pan: -41 }]);
  const last = seen[0]!.axis.at(-2);
  expect(last).toMatch(/^[+-]\d+\.\d\d%$/);
  for (const { rows, axis } of seen) {
    expect([rows, axis.at(-2)]).toEqual([['% since the close of Oct 19, 2027'], last]);
  }
  expect(new Set(seen.map(({ first }) => first.time)).size).toBeGreaterThan(3);
});

/** Three sessions of New York with one price each, 50, 55 and 60, in bars of `minutes`, or one bar a day. */
function sessions(minutes: number | null): Bar[] {
  return [50, 55, 60].flatMap((close, i) => {
    const day = Date.UTC(2026, 2, 11) + i * DAY;
    if (!minutes) {
      return daysAt([close], day);
    }
    const step = minutes * 60_000;
    return Array.from({ length: Math.ceil((6.5 * 3_600_000) / step) }, (_, k) => ({
      ...daysAt([close], day + 13.5 * 3_600_000 + k * step)[0]!,
    }));
  });
}

test('one day, one number, on every interval and on every clock', async ({ page }) => {
  for (const [interval, minutes, timezone, base] of [
    ['5m', 5, undefined, 'Mar 11, 2026, 15:55'],
    ['1h', 60, undefined, 'Mar 11, 2026, 15:30'],
    ['1D', null, undefined, 'Mar 11, 2026'],
    ['5m', 5, 'Asia/Tokyo', 'Mar 12, 2026, 04:55'],
  ] as const) {
    const info = { timezone: 'America/New_York', intervals: ['5m', '1h', '1D'] as ('5m' | '1h' | '1D')[] };
    await mountPercent(page, { pages: [sessions(minutes)], info, chart: { interval, timezone } });
    await pick(page, '2026-03-12');
    const { rows, axis } = await readFrame(page);
    expect([rows.at(0), axis.slice(-2)], interval).toEqual([`% since the close of ${base}`, ['+20.00%', '60.00']]);
  }
});

test('the history begins later: its first bar', async ({ page }) => {
  await mountPercent(page, { bars: 100 });
  await pick(page, '2020-01-02');
  expect((await readFrame(page)).rows).toEqual(['% since the close of Jan 1, 2026']);
  expect(await requests(page)).toBe(2);
});

test('a page fails: the line stays, and it goes on by itself', async ({ page }) => {
  await mountDays(page);
  await page.evaluate(() => void window.chart.feed.pages.splice(1, 0, new Error('boom')));
  await watchLines(page);
  await pick(page, BACK);
  expect((await readFrame(page)).rows).toEqual(['Loading back to Sep 8, 2026']);
  await expect.poll(async () => (await readFrame(page)).rows).toEqual(['% since the close of Sep 7, 2026']);
  expect(await page.evaluate(() => window.chart.errors.map(({ message }) => message))).toEqual(['boom']);
  expect(await lines(page)).toHaveLength(3);
});

test('another day while the first one loads, and none', async ({ page }) => {
  await mountDays(page);
  await load(page, {}, 1);
  await pick(page, BACK);
  expect(await requests(page)).toBe(2);
  await pick(page, undefined);
  await page.evaluate(() => window.arrive());
  await settle(page);
  expect(await requests(page)).toBe(2);
  // Five pages of its own, and the seventh is the last one that there is.
  await pick(page, FAR);
  expect([await requests(page), (await readFrame(page)).rows]).toEqual([7, ['% since the close of Feb 19, 2026']]);
});

test('another interval and back, another symbol: the day stays, and each one counts anew', async ({ page }) => {
  await mountDays(page);
  await pick(page, FAR);
  for (const changes of [{ interval: '1h' }, { interval: '1D' }, { symbol: 'MSFT' }] as const) {
    await load(page, changes);
    await settle(page);
    const { rows } = await readFrame(page);
    expect([await requests(page), rows[0]]).toEqual([
      6,
      expect.stringMatching(/^Feb 20, 2026 is too far back for 1[hD] · %/),
    ]);
  }
});

test('a reload and a new login keep the percentage', async ({ page }) => {
  await mountDays(page);
  await pick(page, BACK);
  await page.evaluate(
    () => (window.days = window.days.map((bar) => ({ ...bar, close: bar.close * 2, high: bar.high * 2 }))),
  );
  await watchLines(page);
  const before = await readFrame(page);
  await load(page);
  await expect.poll(async () => (await readFrame(page)).last.close).toBe(before.last.close * 2);
  await page.evaluate(() => {
    const next = Object.assign(new window.harness.FakeDatafeed(), { trades: true });
    next.pages = Array.from({ length: 7 }, (_, i) =>
      window.days.slice(600 - 100 * i, 700 - 100 * i).map((bar) => ({ ...bar, close: 77, high: 300 })),
    );
    window.chart.chart.update({ datafeed: next });
  });
  await expect.poll(async () => (await readFrame(page)).last.close).toBe(77);
  expect(await lines(page)).toEqual(['percent: % since the close of Sep 7, 2026']);
});

test('prices on the axis: no page is asked for', async ({ page }) => {
  await mountDays(page);
  await page.evaluate((since) => window.scales.set({ since }), FAR);
  await settle(page);
  expect([await requests(page), (await readFrame(page)).rows]).toEqual([1, []]);
});

test('the page arrives during a drag: prices until the release', async ({ page }) => {
  await mountDays(page);
  await load(page, {}, 1);
  await page.evaluate(() => {
    const { close } = window.days.at(-1)!;
    window.line = window.harness.grabLine(close);
    window.chart.chart.update({ modules: [window.scales, window.line] });
  });
  await pick(page, '2027-07-01');
  const loading = { rows: ['Loading back to Jul 1, 2027'], state: 'price' };
  expect(await readFrame(page)).toMatchObject(loading);
  const y = Math.round(await heightOf(page, await page.evaluate(() => window.days.at(-1)!.close)));
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 30, 3);
  await page.evaluate(() => window.arrive());
  await settle(page);
  expect(await requests(page)).toBe(2);
  expect(await readFrame(page)).toMatchObject(loading);
  await page.mouse.up();
  await nextFrame(page);
  expect(await readFrame(page)).toMatchObject({ rows: ['% since the close of Jun 30, 2027'], state: 'percent' });
});

test('spoken: loading, too far back, and the next day. Not the base', async ({ page }) => {
  await mountDays(page);
  await page.evaluate(() => window.chart.chart.update({ onChange: undefined }));
  await listen(page);
  const heard = async () => (await told(page)).filter(Boolean).map((text) => text.replaceAll('\u00a0', ' '));
  await pick(page, FAR);
  expect(await heard()).toEqual([
    'Loading back to Feb 20, 2026',
    expect.stringMatching(/^Feb 20, 2026 is too far back for 1D · % since the close of /),
  ]);
  await framesAfter(page, [{ pan: 1 }, { pan: 3 }]);
  expect(await heard()).toEqual([]);
  await pick(page, BACK);
  expect(await heard()).toEqual(['% since the close of Sep 7, 2026']);
  await pick(page, '2026-09-10');
  expect(await heard()).toEqual(['% since the close of Sep 9, 2026']);
});

test('no line ends within a date, however narrow the chart is', async ({ page }) => {
  await mountPercent(page, { width: 390, pages: [daysAt([-37.63, 10, 12, 13, 15], Date.UTC(2020, 3, 20))] });
  const counts = await page.evaluate(async () => {
    const text = document.querySelector('[data-part=legend-row] span')!.firstChild as Text;
    const linesFrom = (start: number) => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, text.length);
      return new Set([...range.getClientRects()].map(({ top }) => top)).size;
    };
    const counts = [];
    for (let width = 390; width >= 300; width -= 5) {
      window.chart.box.style.width = `${width}px`;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      counts.push([linesFrom(text.data.indexOf('Apr')), linesFrom(0)]);
    }
    return counts;
  });
  expect(new Set(counts.map(([date]) => date))).toEqual(new Set([1]));
  expect(counts.at(-1)).toEqual([1, 2]);
});
