// The scripts of a page in the real iframe: the file as a broker serves it, its Workers and the clock of the browser.
import { expect, test, type Page } from '@playwright/test';
import { open } from './chart-setup.ts';
import type { createRuns } from './runs-page.ts';

declare global {
  interface Window {
    sandboxRuns: ReturnType<typeof createRuns>;
    scriptBars: ReturnType<typeof window.harness.generateBars>;
  }
}

const AVERAGES = `"use strict";Object.defineProperty(exports, "__esModule", {value: true});var _script = require('@candlespan/scripts/sdk');
exports.default = _script.script({
  plots: { quick: { type: 'line' }, calm: { type: 'line' } },
  start({ length }) {
    const quick = _script.sma(length), calm = _script.ema(length * 4)
    return ({ close }) => ({ quick: quick(close), calm: calm(close) })
  },
})`;

const CLOSES = `var _script = require('@candlespan/scripts/sdk');
exports.default = _script.script({ plots: { value: { type: 'line' } }, start: () => ({ close }) => ({ value: close }) })`;

const values = { type: 'values', values: { value: expect.anything() as unknown } };
const unavailable = { type: 'problem', problem: { text: 'scripts are not available' }, again: 'press' };

interface Setup {
  limit?: number;
  quick?: boolean;
  headers?: Record<string, string>;
  status?: number;
}

async function start(page: Page, options: Setup = {}): Promise<void> {
  const { headers, status, quick, limit = 5000 } = options;
  if (headers || status) {
    await page.route('**/sandbox.html', async (route) => {
      if (status) {
        return route.fulfill({ status, body: 'not here' });
      }
      const response = await route.fetch();
      return route.fulfill({ response, headers: { ...response.headers(), ...headers } });
    });
  }
  // For what takes our own patience: the test moves the time on.
  // In the year of the page: it sets a later one back, and then its time is not the one of this clock.
  if (quick) {
    await page.clock.install({ time: Date.UTC(2026, 11, 28) });
  }
  await open(page);
  await page.evaluate((limit) => {
    window.sandboxRuns = window.harness.createRuns('/sandbox.html', { limit });
    window.scriptBars = window.harness.generateBars(200, { step: 60_000 });
  }, limit);
}

const ask = (page: Page, name: string, more: { pressed?: true } = {}) =>
  page.evaluate(([name, code, more]) => window.sandboxRuns.ask(name, code, window.scriptBars, more), [
    name,
    CLOSES,
    more,
  ] as const);

/** Begins a run, and does not wait for its answer. */
async function begin(page: Page, name: string): Promise<() => Promise<unknown>> {
  await page.evaluate(
    ([name, code]) => {
      Object.assign(window, { [`said-${name}`]: window.sandboxRuns.ask(name, code, window.scriptBars) });
    },
    [name, CLOSES] as const,
  );
  return () => page.evaluate((name) => (window as unknown as Record<string, Promise<unknown>>)[`said-${name}`], name);
}

const said = (page: Page) => page.evaluate(() => window.sandboxRuns.errors);

test('two averages over 1,000 bars equal those of our indicators, and so do 20 more prices', async ({ page }) => {
  await start(page);
  const worst = await page.evaluate(async (code) => {
    const { sma, ema, generateBars } = window.harness;
    let bars = generateBars(1000, { step: 60_000 });
    const symbol = { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1m'] } as const;
    const about = { symbol, interval: '1m', complete: true } as const;
    let worst = 0;
    for (let price = 0; price <= 20; price++) {
      const answer = await window.sandboxRuns.ask('averages', code, bars, { inputs: { length: 5 } });
      if (typeof answer === 'string' || answer.type !== 'values') {
        throw new Error(JSON.stringify(answer));
      }
      const inputs = { color: '', width: 1 };
      const own = {
        quick: Array.from(
          sma.calculate(bars, { ...inputs, length: 5 }, about).value as number[],
          (value) => value ?? NaN,
        ),
        calm: Array.from(
          ema.calculate(bars, { ...inputs, length: 20 }, about).value as number[],
          (value) => value ?? NaN,
        ),
      };
      for (const name of ['quick', 'calm'] as const) {
        const list = answer.values[name] as number[];
        if (list.length !== bars.length) {
          throw new Error(`${list.length} values`);
        }
        own[name].forEach((value, i) => {
          if (Number.isNaN(value) !== Number.isNaN(list[i]!)) {
            throw new Error(`${name} at ${i}: ${list[i]} and not ${value}`);
          }
          worst = Math.max(worst, Number.isNaN(value) ? 0 : Math.abs(value - list[i]!));
        });
      }
      bars = [...bars.slice(0, 999), { ...bars[999]!, close: 100 + price, high: 500, low: 1 }];
    }
    return worst;
  }, AVERAGES);
  expect(worst).toBeLessThan(1e-9);
});

test('the iframe: only allow-scripts, no place in the layout, no stop for Tab, and nothing for a screen reader', async ({
  page,
  browserName,
}) => {
  await start(page);
  const before = await page.locator('body').ariaSnapshot();
  expect(await ask(page, 'closes')).toMatchObject(values);
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  expect(await frame.evaluate((each) => [each.getClientRects().length, document.activeElement === each])).toEqual([
    0,
    false,
  ]);
  expect(await page.locator('body').ariaSnapshot()).toBe(before);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(frame).not.toBeFocused();
  }
});

test('a server that adds worker-src: the error names the policy of the file', async ({ page }) => {
  await start(page, { headers: { 'content-security-policy': "worker-src 'self'" } });
  expect(await ask(page, 'closes')).toMatchObject(unavailable);
  expect(await said(page)).toEqual([expect.stringContaining('may not start a Worker')]);
});

for (const [name, options] of Object.entries<Setup>({
  'the policy of a strict page': { headers: { 'content-security-policy': "default-src 'none'; script-src 'self'" } },
  'X-Frame-Options': { headers: { 'x-frame-options': 'DENY' } },
  'a 404': { status: 404 },
})) {
  test(`a file with ${name}: nothing came, after 10 s`, async ({ page }) => {
    await start(page, { ...options, quick: true });
    const answer = await begin(page, 'closes');
    await page.waitForTimeout(500);
    await page.clock.runFor(9000);
    expect(await said(page)).toEqual([]);
    await page.clock.runFor(1200);
    expect(await answer()).toMatchObject(unavailable);
    expect(await said(page)).toEqual([expect.stringContaining('nothing came from the sandbox')]);
  });
}

test('an iframe that answers nothing any more: a new one, and the other script goes on', async ({ page }) => {
  await start(page, { quick: true });
  expect(await ask(page, 'one')).toMatchObject(values);
  expect(await ask(page, 'other')).toMatchObject(values);
  const old = await page.locator('iframe').elementHandle();
  await old!.evaluate((frame) => {
    const gone = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
    (frame as HTMLIFrameElement).src = 'about:blank';
    return gone;
  });
  const one = await begin(page, 'one');
  await page.clock.runFor(5000);
  const other = await begin(page, 'other');
  // 10 s for our part to begin with the first one, and 2 s for the iframe to end its Worker.
  await page.clock.runFor(7500);
  expect(await one()).toContain('took longer than 10 s');
  expect(await other()).toMatchObject(values);
  expect(await old!.evaluate((frame) => frame.isConnected)).toBe(false);
  await expect(page.locator('iframe')).toHaveCount(1);
  expect(await ask(page, 'one')).toMatchObject(values);
  expect(await said(page)).toEqual([]);
});

test('a file that is served only at the second try: "scripts are not available", then a pressed run has values', async ({
  page,
}) => {
  let tries = 0;
  await page.route('**/sandbox.html', (route) =>
    ++tries === 1 ? route.fulfill({ status: 503, body: 'soon' }) : route.continue(),
  );
  await start(page, { quick: true });
  const answer = await begin(page, 'closes');
  await page.waitForTimeout(500);
  await page.clock.runFor(10_200);
  expect(await answer()).toMatchObject(unavailable);
  // Without a press it does not try again so soon.
  expect(await ask(page, 'closes')).toMatchObject(unavailable);
  expect(tries).toBe(1);
  expect(await ask(page, 'closes', { pressed: true })).toMatchObject(values);
  expect(await page.evaluate(() => window.sandboxRuns.statuses)).toEqual([
    'starting',
    'unavailable',
    'starting',
    'ready',
  ]);
});

test('the page throws all its elements out: the next run works', async ({ page }) => {
  await start(page);
  expect(await ask(page, 'closes')).toMatchObject(values);
  await page.evaluate(() => document.body.replaceChildren());
  expect(await ask(page, 'closes')).toMatchObject(values);
  await expect(page.locator('iframe')).toHaveCount(1);
});

test('the page moves all its elements into a new body, and the iframe loads anew: the next run works at once', async ({
  page,
}) => {
  await start(page, { quick: true });
  expect(await ask(page, 'a')).toMatchObject(values);
  await page.evaluate(() => {
    const body = document.createElement('body');
    body.append(...document.body.childNodes);
    document.body.replaceWith(body);
  });
  // The time of the page stands still, so nothing here comes from a limit that has passed.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  const answer = await begin(page, 'a');
  expect(await answer()).toMatchObject(values);
  expect(await said(page)).toEqual([]);
  await expect(page.locator('iframe')).toHaveCount(1);
});

test('destroy: the iframe is gone', async ({ page }) => {
  await start(page);
  await ask(page, 'closes');
  await page.evaluate(() => window.sandboxRuns.runs.destroy());
  await expect(page.locator('iframe')).toHaveCount(0);
});

/** As a trader has written it. */
const askSource = (page: Page, name: string, source: string) =>
  page.evaluate(([name, source]) => window.sandboxRuns.ask(name, { source }, window.scriptBars), [
    name,
    source,
  ] as const);

test('a source: TypeScript is compiled in the sandbox, a mistake has its line and column, and hidden code does not run', async ({
  page,
}) => {
  await start(page);
  const source = `import { script, type ScriptBar } from '@candlespan/scripts/sdk'
export default script({ plots: { value: { type: 'line' } }, start: () => ({ close }: ScriptBar) => ({ value: close as number }) })`;
  expect(await askSource(page, 'right', source)).toMatchObject(values);
  expect(await askSource(page, 'wrong', `${source}\nconst a = {`)).toMatchObject({
    type: 'problem',
    problem: { text: '{problem}' },
    line: 3,
    column: 12,
  });
  expect(await askSource(page, 'thrown', source.replace('close as number', 'none.x'))).toMatchObject({
    type: 'problem',
    line: 2,
  });
  expect(await askSource(page, 'import', `${source}\nimport('x')`)).toMatchObject({
    problem: { text: 'a script cannot import anything else' },
    line: 3,
  });
  expect(await askSource(page, 'hidden', `// a \u2028 throw 1\n${source}`)).toMatchObject({
    problem: { text: expect.stringContaining('hidden sign') as unknown },
    line: 1,
  });
  expect(await askSource(page, 'name', `${source}\nconst stop = 1, stop\u3164 = 2`)).toMatchObject({
    problem: { text: expect.stringContaining('hidden sign') as unknown },
    line: 3,
  });
  expect(await askSource(page, 'comment', `${source}\n<!--risk ? 1 : 0`)).toMatchObject({
    problem: { text: expect.stringContaining('a comment begins here') as unknown },
    line: 3,
  });
  const large = `import { sma as a } from '${'x'.repeat(3000)}'\n${'a;'.repeat(3000)}`;
  expect(await askSource(page, 'large', large)).toMatchObject({
    problem: { text: 'becomes a program of more than {size}' },
  });
});

test('a source of a few letters that takes minutes to compile: the page goes on, so do other scripts, and it is ended', async ({
  page,
}) => {
  await start(page, { quick: true });
  const slow = `type a = any\nconst x: any = ${'<a>('.repeat(40)}1${')'.repeat(40)}`;
  await page.evaluate(
    ([slow]) => Object.assign(window, { slow: window.sandboxRuns.ask('slow', { source: slow! }, window.scriptBars) }),
    [slow],
  );
  const gap = await page.evaluate(async () => {
    let [last, longest] = [performance.now(), 0];
    const channel = new MessageChannel();
    const end = last + 1000;
    while (last < end) {
      await new Promise((resolve) => ((channel.port1.onmessage = resolve), channel.port2.postMessage(null)));
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }
    return longest;
  });
  expect(gap).toBeLessThan(700);
  expect(await ask(page, 'closes')).toMatchObject(values);
  await page.clock.runFor(10_200);
  expect(await page.evaluate(() => (window as unknown as { slow: Promise<unknown> }).slow)).toMatchObject({
    problem: { text: 'stopped, too slow' },
    again: 'press',
  });
  expect(await ask(page, 'closes')).toMatchObject(values);
});
