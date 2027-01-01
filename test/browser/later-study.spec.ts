// An indicator whose values come later, with a study that answers when the test says so.
import { expect, test, type Page } from '@playwright/test';
import type { LaterAnswer, LaterIndicator } from '../../src/indicators.ts';
import { colored, nextFrame, open } from './chart-setup.ts';
import { button, chartRoot, field, form } from './indicators-setup.ts';

declare global {
  interface Window {
    /** Ends the last call: with the closes, a problem or an error. */
    endStudy(end?: { problem: string; again: 'change' | 'press' } | 'error'): void;
    studyCalls: number;
    /** Whether each call is answered at once. */
    studyIsQuick: boolean;
    studySpoken: string[];
    /** Another price of the newest bar, or the first of the next one. */
    studyPrice(close: number, isNext?: boolean): void;
    /** The chart gets another language, and keeps the study. */
    studySpeaks(texts: Record<string, string>): void;
  }
}

interface Setup {
  runs?: 'close' | 'price';
  look?: 'dark' | 'light';
  polish?: boolean;
  width?: number;
  credit?: LaterIndicator['credit'];
}

async function mountStudy(
  page: Page,
  { runs = 'price', look, polish, width = 800, credit }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ runs, look, polish, width, credit }) => {
      const { harness } = window;
      const bars = harness.generateBars(120, { step: 86_400_000 });
      let last = bars.at(-1)!;
      window.studyCalls = 0;
      window.studyIsQuick = false;
      window.studySpoken = [];
      const flow: LaterIndicator = {
        id: 'flow',
        name: 'Order flow',
        pane: 'own',
        runs,
        credit,
        plots: { value: { type: 'line', color: 'color', width: 'width' } },
        inputs: {
          length: { type: 'integer', label: 'Length', default: 3, min: 1, max: 500 },
          color: { type: 'color', label: 'Color', default: '#ff00ff' },
          width: { type: 'number', label: 'Line width', default: 4, min: 0.5, max: 10 },
        },
        run: ({ bars }) =>
          new Promise<LaterAnswer>((resolve, reject) => {
            window.studyCalls++;
            window.endStudy = (end) => {
              if (end === 'error') {
                reject(new Error('down'));
              } else if (end) {
                resolve({ type: 'problem', problem: { text: end.problem }, again: end.again });
              } else {
                resolve({ type: 'values', values: { value: bars.map(({ close }) => close) }, warmup: 0 });
              }
            };
            if (window.studyIsQuick) {
              window.endStudy();
            }
          }),
      };
      window.studyPrice = (close, isNext) => {
        last = isNext
          ? { time: last.time + 86_400_000, open: close, high: close, low: close, close }
          : { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) };
        window.chart.feed.emit(last);
      };
      const studies = harness.indicators({ available: [flow], initial: [{ id: 'flow' }] });
      window.studySpeaks = (texts) =>
        window.chart.chart.update({ modules: [harness.language({ locale: 'pl', texts }), studies] });
      const modules = [
        ...(look ? [harness.theme(harness[look])] : []),
        ...(polish ? [harness.language(harness.pl)] : []),
        studies,
      ];
      window.chart = harness.mount({
        width,
        bare: Boolean(look),
        pages: [bars],
        chart: { timezone: 'Etc/UTC', modules },
      });
      for (const region of window.chart.box.querySelectorAll('[aria-live]')) {
        new MutationObserver(() => region.textContent && window.studySpoken.push(region.textContent)).observe(region, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
    },
    { runs, look, polish, width, credit },
  );
  await expect.poll(() => page.evaluate(() => window.studyCalls)).toBe(1);
}

/** A clock of the page that is four times slower: what the row says for less than a second stays long enough to be seen on a busy machine. */
const slowClock = (page: Page) =>
  page.addInitScript(() => {
    const [now, later] = [performance.now.bind(performance), window.setTimeout.bind(window)];
    performance.now = () => now() / 4;
    window.setTimeout = ((run: () => void, ms = 0) => later(run, ms * 4)) as typeof window.setTimeout;
  });

const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'Order flow' });
const end = (page: Page, how?: Parameters<Window['endStudy']>[0]) => page.evaluate((how) => window.endStudy(how), how);
/** Answers, and once more if the chart has heard meanwhile that there are no older bars. */
async function answer(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.studyIsQuick = true;
    window.endStudy();
  });
  await expect(row(page)).toHaveText(/\d$|close$/, { timeout: 20_000 }); // what was late says so for 2 s more, and `slowClock` makes them 8
  await nextFrame(page);
  await page.evaluate(() => (window.studyIsQuick = false));
}
const price = (page: Page, close: number, isNext?: boolean) =>
  page.evaluate(([close, isNext]) => window.studyPrice(close, isNext), [close, isNext] as const);
const calls = (page: Page) => page.evaluate(() => window.studyCalls);
const again = (page: Page) => button(page, 'Try again: Order flow 3');

test('1 s without an answer: "calculating", then the line and the number', async ({ page }) => {
  await slowClock(page);
  await mountStudy(page);
  await expect(row(page)).toHaveText('Order flow 3–');
  await expect(row(page)).toHaveText('Order flow 3–calculating');
  expect(await colored(page, '#ff00ff')).toBe(0);
  await end(page);
  await expect(row(page)).toHaveText(/^Order flow 3\d+\.\d+$/);
  expect(await colored(page, '#ff00ff')).toBeGreaterThan(500);
});

test('a price that waits for its value: late, then a dash and a shorter line, and all of it again with the answer', async ({
  page,
}) => {
  await slowClock(page);
  await mountStudy(page);
  await answer(page);
  const before = await calls(page);
  const whole = await colored(page, '#ff00ff');
  const { close } = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
  await price(page, close + 0.01);
  await expect(row(page)).toHaveText(/\d, late$/);
  await nextFrame(page);
  expect(await colored(page, '#ff00ff')).toBe(whole);
  await expect(row(page)).toHaveText('Order flow 3–');
  expect(await calls(page)).toBe(before + 1);
  await nextFrame(page);
  const shorter = await colored(page, '#ff00ff');
  expect(shorter).toBeLessThan(whole);
  expect(shorter).toBeGreaterThan(whole * 0.9);
  await answer(page); // on a slow page the chart has looked for missed bars meanwhile, and asks again
  expect(await colored(page, '#ff00ff')).toBeGreaterThan(shorter);
});

test.describe('a failure', () => {
  test.use({ hasTouch: true });
  // By itself the chart asks again about 2 s after a failure: on a busy machine before the test has pressed. Here only a press does.
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      const later = window.setTimeout.bind(window);
      window.setTimeout = ((run: () => void, ms = 0) => (ms < 1500 ? later(run, ms) : 0)) as typeof window.setTimeout;
    }),
  );

  for (const [name, press] of [
    ['mouse', (page: Page) => again(page).click()],
    ['finger', (page: Page) => again(page).tap()],
    ['keyboard', (page: Page) => again(page).press('Enter')],
  ] as const) {
    test(`"Try again" by ${name}: the focus stays, a failure after it is spoken again, and with an answer it is on the chart`, async ({
      page,
      browserName,
    }) => {
      // Safari gives the focus to no button that is pressed by a mouse or a finger: then the chart has it. WebKit on Linux does.
      const focused =
        browserName === 'webkit' && process.platform === 'darwin' && name !== 'keyboard'
          ? chartRoot(page)
          : again(page);
      await mountStudy(page);
      await end(page, 'error');
      await expect(row(page)).toHaveText('Order flow 3–gave no usable answer');
      await again(page).focus();
      await press(page);
      await expect(row(page)).toHaveText('Order flow 3–calculating');
      await expect(focused).toBeFocused();
      expect(await calls(page)).toBe(2);
      await end(page, 'error');
      await expect(row(page)).toContainText('gave no usable answer');
      await expect
        .poll(
          async () =>
            (await page.evaluate(() => window.studySpoken)).filter((text) => text.includes('gave no usable answer'))
              .length,
        )
        .toBe(2);
      await expect(focused).toBeFocused();
      // Another press than the one before, and not its double.
      await page.waitForTimeout(600);
      await press(page);
      await expect.poll(() => calls(page)).toBe(3);
      await end(page);
      await expect(row(page)).toHaveText(/\d$/);
      await expect(again(page)).toHaveCount(0);
      await expect(chartRoot(page)).toBeFocused();
    });
  }
});

test('a problem with "change" stands in the open form, also in one that is opened later, and goes with another input', async ({
  page,
}) => {
  await mountStudy(page);
  const settings = button(page, 'Settings of Order flow 3');
  await settings.focus();
  await page.keyboard.press('Enter');
  await end(page, { problem: 'at most 7 days', again: 'change' });
  const reason = form(page).getByText('at most 7 days');
  await expect(reason).toBeVisible();
  await expect(field(page, 'Length')).toHaveAttribute('aria-invalid', 'true');
  await page.keyboard.press('Escape');
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect(reason).toBeVisible();
  await page.evaluate(() => window.studySpeaks({ 'at most 7 days': 'najwyżej 7 dni' }));
  await expect(form(page).getByText('najwyżej 7 dni')).toBeVisible();
  await page.evaluate(() => window.studySpeaks({}));
  await expect(reason).toBeVisible();
  // One about what is in the field comes first.
  await field(page, 'Length').fill('501');
  await expect(form(page)).toContainText('500');
  await expect(reason).toHaveCount(0);
  await field(page, 'Length').fill('5');
  await expect(field(page, 'Length')).toHaveAttribute('aria-invalid', 'false');
  await expect(reason).toHaveCount(0);
});

test('close: "at the last close", then a new bar and an answer after a while', async ({ page }) => {
  await mountStudy(page, { runs: 'close' });
  await answer(page);
  await expect(row(page)).toHaveText(/^Order flow 3\d+\.\d+at the last close$/);
  const { close } = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!);
  // In every frame: on a busy machine this second can pass between two looks from outside.
  const late = page.waitForFunction(() =>
    /\d, late$/.test(document.querySelector('[data-part=legend-row]')!.textContent!),
  );
  await price(page, close, true);
  await late;
  await expect(row(page)).toHaveText('Order flow 3–');
  await end(page);
  await expect(row(page)).toHaveText(/^Order flow 3\d+\.\d+(, late)?at the last close$|^Order flow 3\d+\.\d+, late$/);
});

for (const [name, setup] of Object.entries<Setup>({
  dark: { look: 'dark' },
  light: { look: 'light' },
  phone: { look: 'light', width: 390 },
  polish: { look: 'dark', polish: true },
})) {
  test(`how it looks, ${name}`, async ({ page }) => {
    await mountStudy(page, { ...setup, credit: { text: 'study by {author}', values: { author: 'Anna' } } });
    await end(page, 'error');
    await expect(row(page)).toContainText(setup.polish ? 'nie dał użytecznej odpowiedzi' : 'gave no usable answer');
    await nextFrame(page);
    await expect(page.locator('body > div')).toHaveScreenshot(`later-study-${name}.png`, { threshold: 0.05 });
  });
}
