// The file that a broker serves for scripts, with the smallest page that can speak with it.
import { expect, test, type Page } from '@playwright/test';
import { calendarOf } from '../../src/run/calendar.ts';
import { firstOther, storedAnswers } from '../helpers/scripts/stored-answers.ts';
import type {} from './sandbox/host.ts';

const AVERAGES = `"use strict";Object.defineProperty(exports, "__esModule", {value: true});var _script = require('@candlespan/scripts/sdk');
exports.default = _script.script({
  plots: { quick: { type: 'line' }, calm: { type: 'line' } },
  start({ length }) {
    const quick = _script.sma(length), calm = _script.ema(length * 4)
    return ({ close }) => ({ quick: quick(close), calm: calm(close) })
  },
})`;

const open = async (page: Page, options?: { sandbox: boolean }) => {
  await page.goto('/test/browser/sandbox/host.html');
  await page.waitForFunction(() => Boolean(window.sandboxHost));
  return page.evaluate((options) => window.sandboxHost.open('/sandbox.html', options), options);
};

test('hello, ready, and two averages over 50 bars', async ({ page }) => {
  expect(await open(page)).toBe('hello');
  const { values, closes } = await page.evaluate(async (code) => {
    const { start, run, bars } = window.sandboxHost;
    const started = await start(code);
    if (!('ready' in started)) {
      throw new Error(JSON.stringify(started));
    }
    const fifty = bars(50);
    const ran = await run(started.worker, fifty, { inputs: { length: 5 } });
    if (!('values' in ran)) {
      throw new Error(JSON.stringify(ran));
    }
    return { values: ran.values, closes: fifty.map(({ close }) => close) };
  }, AVERAGES);
  expect([values.quick!.length, values.calm!.length]).toEqual([50, 50]);
  expect(values.quick!.slice(0, 4)).toEqual([null, null, null, null]);
  const mean = (list: number[]) => list.reduce((sum, value) => sum + value) / list.length;
  for (const i of [4, 20, 49]) {
    expect(values.quick![i]).toBeCloseTo(mean(closes.slice(i - 4, i + 1)), 9);
  }
});

test('the first answer over 50,000 bars, then 20 prices with one bar each: as one run over all of them', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async (code) => {
    const { start, run, bars } = window.sandboxHost;
    const all = bars(50_000);
    const valuesOf = async (worker: number, options: object) => {
      const ran = await run(worker, all, { inputs: { length: 20 }, ...options });
      if (!('values' in ran)) {
        throw new Error(JSON.stringify(ran));
      }
      return ran.values;
    };
    const [one, fresh] = [await start(code), await start(code)];
    if (!('ready' in one) || !('ready' in fresh)) {
      throw new Error('not ready');
    }
    const first = await valuesOf(one.worker, {});
    let last: Record<string, (number | null)[]> = {};
    for (let i = 1; i <= 20; i++) {
      all[49_999] = { ...all[49_999]!, close: 100 + i, high: 200 };
      last = await valuesOf(one.worker, { from: 49_999, known: 49_999 });
    }
    const whole = await valuesOf(fresh.worker, {});
    const joined = Object.entries(first).map(([name, list]) => [...list.slice(0, 49_999), ...last[name]!]);
    return {
      isSame: JSON.stringify(joined) === JSON.stringify(Object.values(whole)),
      lengths: Object.values(last).map(({ length }) => length),
    };
  }, AVERAGES);
  expect(result).toEqual({ isSame: true, lengths: [1, 1] });
});

test('every function of the library gives the stored answers, bit by bit', async ({ page }) => {
  await open(page);
  const { bars, programs } = storedAnswers();
  for (const { code, values } of programs) {
    const ran = await page.evaluate(
      async ({ code, bars }) => {
        const { start, run } = window.sandboxHost;
        const started = await start(code);
        return 'ready' in started ? run(started.worker, bars) : started;
      },
      { code, bars },
    );
    if (!('values' in ran)) {
      throw new Error(JSON.stringify(ran));
    }
    expect(firstOther(values, ran.values)).toBeNull();
  }
});

test.describe('a computer in Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('the calendar is that of the exchange, and no other clock is open', async ({ page }) => {
    await open(page);
    // The night in March in which New York changes its clocks. `sandboxHost.run` says that the bars are of that zone.
    const from = Date.UTC(2026, 2, 8, 4);
    const bars = Array.from({ length: 40 }, (_, i) => ({
      time: from + i * 900_000,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
      closed: true,
    }));
    const names = ['hour', 'minute', 'weekday', 'newDay', 'newWeek', 'newMonth'] as const;
    const code = `const { script } = require('@candlespan/scripts/sdk')
exports.default = script({
  plots: { ${[...names, 'date', 'names'].map((name) => `${name}: { type: 'columns' }`).join(', ')} },
  start: () => (bar) => ({
    ${names.map((name) => `${name}: Number(bar.${name})`).join(', ')},
    date: Number(bar.date.replaceAll('-', '')),
    names: Number(typeof Date !== 'undefined' || typeof Intl !== 'undefined'),
  }),
})`;
    const ran = await page.evaluate(
      async ({ code, bars }) => {
        const { start, run } = window.sandboxHost;
        const started = await start(code);
        return 'ready' in started ? run(started.worker, bars) : started;
      },
      { code, bars },
    );
    if (!('values' in ran)) {
      throw new Error(JSON.stringify(ran));
    }
    const calendar = calendarOf('America/New_York', '1m');
    const right = bars.map(({ time }, i) => calendar(time, bars[i - 1]?.time ?? NaN));
    for (const name of names) {
      expect(ran.values[name]).toEqual(right.map((each) => Number(each[name])));
    }
    expect(ran.values.date).toEqual(right.map(({ date }) => Number(date.replaceAll('-', ''))));
    expect(ran.values.hour!.slice(3, 17)).toEqual([23, 0, 0, 0, 0, 1, 1, 1, 1, 3, 3, 3, 3, 4]);
    expect(new Set(ran.values.names)).toEqual(new Set([0]));
  });
});

test('a syntax error, a second let, an import(): unreadable, and the Worker after them works', async ({
  page,
  browserName,
}) => {
  await open(page);
  const [bracket, twice, imported, good] = await page.evaluate(async (code) => {
    const { start } = window.sandboxHost;
    return [
      await start('\nlet a = [1, 2;\n'),
      await start('let a = 1\nlet a = 2'),
      await start('\n\nimport("https://a.b")'),
      await start(code),
    ];
  }, AVERAGES);
  // The others do not tell why.
  const said = (text: string, line: number) =>
    browserName === 'chromium'
      ? { text: '{problem}', values: { problem: expect.stringContaining(text) as unknown as string }, line }
      : null;
  expect(bracket).toEqual({ unreadable: said('SyntaxError', 2) });
  expect(twice).toEqual({ unreadable: said("'a' has already been declared", 2) });
  expect(imported).toEqual({ unreadable: { text: 'a script cannot import anything else', line: 3 } });
  expect(good).toMatchObject({ ready: true });
});

test('opened without the sandbox attribute: unusable, origin', async ({ page }) => {
  expect(await open(page, { sandbox: false })).toBe('unusable: origin');
});

test('end of an unknown Worker: ended', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.sandboxHost.end(77))).toBe(77);
});

test('a loop is ended, and the console of Chrome stays empty', async ({ page, browserName }) => {
  const lines: string[] = [];
  page.on('console', (message) => void lines.push(message.text()));
  page.on('pageerror', (error) => void lines.push(String(error)));
  await open(page);
  const ran = await page.evaluate(async () => {
    const { start, run, bars } = window.sandboxHost;
    await start('let a = [');
    const started = await start('exports.default = { plots: { a: {} }, start() { for (;;) {} } }');
    if (!('ready' in started)) {
      throw new Error('not ready');
    }
    return [started.worker, await run(started.worker, bars(5), { limit: 300 })];
  });
  expect(ran[1]).toEqual({ ended: ran[0] });
  // Firefox tells of each text that did not become code, and WebKit of each program that it cannot read.
  if (browserName === 'chromium') {
    expect(lines.filter((line) => !line.includes('[vite]'))).toEqual([]);
  }
});
