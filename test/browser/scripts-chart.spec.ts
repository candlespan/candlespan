// Scripts of a trader on a chart, with the real sandbox: what stands in the row, and what is drawn.
import { expect, test, type Page } from '@playwright/test';
import type { Scripts, ScriptsOptions, StoredScript } from '../../src/scripts.ts';
import { nextFrame, open } from './chart-setup.ts';
import { button } from './indicators-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    mine: Scripts;
    /** What the storage has. After a change `mineChanged` tells it. */
    mineStored: StoredScript[];
    mineChanged(): void;
    /** Lets a storage that waits answer. */
    mineArrive(): void;
    /** How often a script began its first run. */
    mineBegan: number;
  }
}

type Limits = Pick<ScriptsOptions, 'blocked' | 'limits'>;

interface Setup extends Limits, Pick<MountOptions, 'bars'> {
  /** The body of the program, instead of that of "Two averages". */
  code?: string;
  /** What it says about itself, where that is something else too. */
  definition?: Partial<NonNullable<StoredScript['program']>['definition']>;
  /** The list arrives with `mineArrive`. */
  waits?: boolean;
  /** What the page before has left, or 'session' for a note that a reload keeps. */
  note?: string;
  /** The languages of the charts, one each. */
  charts?: ('en' | 'pl')[];
}

const QUICK = '#3b82f6';
const CALM = '#e0a030';
const AGAIN = 'Start again: Two averages 10 30';
const ENDLESS = `const { script } = require('@candlespan/scripts/sdk')
exports.default = script({ plots: { quick: { type: 'line' } }, start() { for (;;) {} } })`;

/** Charts in window.charts, the first also in window.chart, with the same script between averages of ours. */
async function mountScripts(page: Page, setup: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(({ code, definition, waits, note, charts = ['en'], bars, ...limits }) => {
    const { harness } = window;
    const script = harness.stored();
    window.mineStored = [
      code
        ? {
            ...script,
            source: null,
            program: { ...script.program!, code, definition: { ...script.program!.definition, ...definition } },
          }
        : script,
    ];
    window.mineBegan = 0;
    const arrived = waits ? new Promise<void>((resolve) => (window.mineArrive = resolve)) : undefined;
    const write = (next: string | null) => {
      if (next) {
        window.mineBegan++;
      }
      if (note !== 'session') {
        return;
      }
      if (next) {
        sessionStorage.setItem('note', next);
      } else {
        sessionStorage.removeItem('note');
      }
    };
    window.mine = harness.scripts({
      sandbox: '/sandbox.html',
      ...limits,
      storage: {
        load: async () => {
          await arrived;
          return window.mineStored;
        },
        watch: (changed) => {
          window.mineChanged = changed;
          return () => {};
        },
      },
      crashNote: { read: () => (note === 'session' ? sessionStorage.getItem('note') : (note ?? null)), write },
    });
    const average = (length: number, color: string) => ({ id: 'ema', inputs: { length, color } }) as const;
    // Those with the same numbers are painted before it, or they would cover its lines.
    const initial = [
      average(10, '#ff00ff'),
      average(30, '#00ffff'),
      { id: 'script:4f1c' },
      average(50, '#ffffff'),
    ] as const;
    window.charts = charts.map((language) =>
      harness.mount({
        height: 300,
        bars,
        locale: 'en-US',
        chart: {
          timezone: 'Etc/UTC',
          modules: [
            ...(language === 'pl' ? [harness.language(harness.pl)] : []),
            harness.indicators({ available: [harness.ema, window.mine], initial: [...initial] }),
          ],
        },
      }),
    );
    window.chart = window.charts[0]!;
  }, setup);
}

const rows = (page: Page) => page.locator('[data-part=legend-row]');
const row = (page: Page) => rows(page).filter({ hasText: 'Two averages' });
/** Both numbers of the script, after its name and its credit. */
const VALUES = /^Two averages 10 30\D*(\d+[.,]\d\d)\s*(\d+[.,]\d\d)$/;

/** How many pixels of its two lines each chart has. */
const drawn = (page: Page) =>
  page.evaluate(
    ([quick, calm]) =>
      window.charts.map(({ canvas }) => [
        window.harness.count(canvas('base'), quick),
        window.harness.count(canvas('base'), calm),
      ]),
    [QUICK, CALM] as const,
  );

/** That the numbers of the script are those of our own averages next to it. Returns them. */
async function expectSameNumbers(page: Page): Promise<string[]> {
  await expect(row(page)).toHaveText(VALUES);
  await nextFrame(page);
  const texts = await rows(page).allTextContents();
  // The length stands right in front of the number.
  const own = texts.flatMap((text) => /^EMA [13]0(\d+\.\d\d)$/.exec(text)?.[1] ?? []);
  const numbers = VALUES.exec(texts.find((text) => text.startsWith('Two averages'))!)!.slice(1);
  expect(numbers).toEqual(own);
  return numbers;
}

test('its lines and numbers, equal to those of our own averages, also under the crosshair', async ({ page }) => {
  await mountScripts(page);
  const newest = await expectSameNumbers(page);
  await expect(row(page)).toContainText('script');
  const [[quick, calm]] = (await drawn(page)) as [[number, number]];
  expect(quick).toBeGreaterThan(100);
  expect(calm).toBeGreaterThan(100);
  await page.mouse.move(300, 200);
  await nextFrame(page);
  expect(await expectSameNumbers(page)).not.toEqual(newest);
});

test('a color per bar, dots and marks with a text: drawn, in the row, and without a problem', async ({ page }) => {
  await mountScripts(page, {
    code: `const { script } = require('@candlespan/scripts/sdk')
      exports.default = script({
        inputs: { up: { type: 'color' }, down: { type: 'color' }, mark: { type: 'color' } },
        plots: { line: { type: 'line' }, dots: { type: 'points' }, turn: { type: 'mark' } },
        start() {
          let count = 0
          return ({ high, low }) => {
            const isEven = Math.floor(count++ / 5) % 2 === 0
            return { line: { value: low, color: isEven ? null : 'down' }, dots: high, turn: { text: 'Turn ' + (isEven ? 1 : 2), color: isEven ? 'mark' : null } }
          }
        },
      })`,
    definition: {
      inputs: {
        up: { type: 'color', label: 'Up', default: '#3b82f6' },
        down: { type: 'color', label: 'Down', default: '#e0a030' },
        mark: { type: 'color', label: 'Mark', default: '#8000ff' },
      },
      plots: {
        line: { type: 'line', color: 'up' },
        dots: { type: 'points', color: 'up' },
        turn: { type: 'mark', place: 'below', color: 'down' },
      },
    },
  });
  await expect(row(page)).toHaveText(/\d+\.\d\d\s*\d+\.\d\d\s*Turn [12]\s*not confirmed yet$/);
  await nextFrame(page);
  const [[up, down]] = (await drawn(page)) as [[number, number]];
  const marks = await page.evaluate(() => window.harness.count(window.chart.canvas('base'), '#8000ff'));
  expect(Math.min(up, down, marks)).toBeGreaterThan(100);
});

test('a list that arrives later: the script stands in its place from the first frame', async ({ page }) => {
  await mountScripts(page, { waits: true });
  await expect(rows(page)).toHaveText([/^EMA 10/, /^EMA 30/, /^script:4f1c.*loading$/, /^EMA 50/]);
  await page.evaluate(() => window.mineArrive());
  await expectSameNumbers(page);
  await expect(rows(page)).toHaveText([/^EMA 10/, /^EMA 30/, /^Two averages/, /^EMA 50/]);
});

const BLOCKED = [/stopped by your broker$/, /zatrzymany przez brokera$/];

/** In the next frame, in both charts: no line and no number. Then the reason, once the chart has asked for it. */
async function blockAndExpect(page: Page): Promise<void> {
  const seen = await page.evaluate(async () => {
    window.mine.update({ blocked: ['script:4f1c'] });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return window.charts.map(({ box }) =>
      [...box.querySelectorAll('[data-part=legend-row]')]
        .map((row) => row.textContent)
        .filter((text) => text.startsWith('Two averages')),
    );
  });
  expect(await drawn(page)).toEqual([
    [0, 0],
    [0, 0],
  ]);
  for (const texts of seen) {
    expect(texts).toEqual([expect.not.stringMatching(/\d[.,]\d\d/)]);
  }
  await expect(row(page)).toHaveText(BLOCKED);
}

test('blocked while it is shown: gone in the next frame of both charts, in their languages', async ({ page }) => {
  await mountScripts(page, { charts: ['en', 'pl'] });
  await expect(row(page)).toHaveText([VALUES, VALUES]);
  await blockAndExpect(page);
});

test('no longer in the list: both rows say so without a value, and then blocked: gone in both charts', async ({
  page,
}) => {
  await mountScripts(page, { charts: ['en', 'pl'] });
  await expect(row(page)).toHaveText([VALUES, VALUES]);
  await page.evaluate(() => {
    window.mineStored = [];
    window.mineChanged();
  });
  await expect.poll(() => page.evaluate(() => window.mine.state.scripts.length)).toBe(0);
  await expect(row(page)).toHaveText([/no longer in your scripts$/, /nie ma go już w twoich skryptach$/]);
  await blockAndExpect(page);
});

test('an endless loop: stopped, started again by mouse and by keyboard, and the prices go on', async ({ page }) => {
  await mountScripts(page, { code: ENDLESS, limits: { run: 300 } });
  await expect(row(page)).toContainText('stopped, too slow');
  const began = () => page.evaluate(() => window.mineBegan);
  const again = button(page, AGAIN);
  const first = await began();
  await again.click();
  await expect.poll(began).toBe(first + 1);
  // While it hangs a price arrives, and the chart shows it.
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, close: 77.77, high: 200, low: 1 });
  });
  await expect(page.locator('[data-part=legend]')).toContainText('77.77');
  await expect(row(page)).toContainText('stopped, too slow');
  const second = await began();
  await again.press('Enter');
  await expect.poll(began).toBe(second + 1);
  await expect(row(page)).toContainText('stopped, too slow');
  expect(await drawn(page)).toEqual([[0, 0]]);
});

test('a daily chart without a sandbox: started again once the file is there', async ({ page }) => {
  await page.route('**/sandbox.html', (route) => route.fulfill({ status: 404, body: 'not here' }));
  await mountScripts(page);
  // It waits 10 s for the file.
  await expect(row(page)).toContainText('scripts are not available', { timeout: 15_000 });
  await page.unroute('**/sandbox.html');
  await button(page, AGAIN).click();
  await expectSameNumbers(page);
});

test('a page that is reloaded in a first run does not ask', async ({ page }) => {
  await mountScripts(page, { code: ENDLESS, limits: { run: 10_000 }, note: 'session' });
  const note = () => page.evaluate(() => sessionStorage.getItem('note'));
  await expect.poll(note).toBe('["v3"]');
  await mountScripts(page, { note: 'session' });
  await expectSameNumbers(page);
  expect(await note()).toBe(null);
});

test('a page that has crashed in a first run asks, and a press starts it', async ({ page }) => {
  await mountScripts(page, { note: '["v3"]' });
  await expect(row(page)).toContainText('Two averages was running when the page closed. Start it again?');
  expect(await page.evaluate(() => window.mineBegan)).toBe(0);
  await button(page, AGAIN).click();
  await expectSameNumbers(page);
});

test('a strict page: a script runs, and nothing is reported', async ({ page }) => {
  await page.goto('/test/browser/csp.html?modules');
  await expect(row(page)).toHaveText(VALUES);
  expect(await page.evaluate(() => document.body.dataset.violations ?? '')).toBe('');
});

test('a chart that is destroyed and made again uses the same sandbox', async ({ page }) => {
  let frames = 0;
  page.on('frameattached', () => frames++);
  await mountScripts(page);
  await expectSameNumbers(page);
  await page.evaluate(() => {
    const { harness, chart, mine } = window;
    chart.chart.destroy();
    chart.box.remove();
    window.chart = harness.mount({
      chart: { modules: [harness.indicators({ available: [mine], initial: [{ id: 'script:4f1c' }] })] },
    });
  });
  await expect(row(page)).toHaveText(VALUES);
  expect(frames).toBe(1);
});
