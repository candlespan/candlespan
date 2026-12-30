// Usage: node test/examples.ts. Builds the package, installs and builds every example and opens each in headless
// Chromium with answers of Binance from a fixture. Only npm needs the network.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect, type Browser } from '@playwright/test';
import { fakeBinance, PRICES } from './examples-binance.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const example = (name: string) => join(root, 'examples', name);
const run = promisify(execFile);

async function command(cwd: string, line: string, env: Record<string, string> = {}): Promise<void> {
  const [file, ...args] = line.split(' ');
  try {
    await run(file!, args, { cwd, env: { ...process.env, NG_CLI_ANALYTICS: 'false', ...env }, maxBuffer: 1e8 });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    throw new Error(`"${line}" failed in ${cwd}\n${stdout}\n${stderr}`, { cause: error });
  }
}

// The development builds are for what only they show: React's Strict Mode, and what Vue and Angular tell their tools.
async function build(name: 'vite' | 'react' | 'vue' | 'svelte' | 'angular'): Promise<void> {
  const cwd = example(name);
  // `npm install` would keep the copy of an older build.
  await command(cwd, 'npm ci --no-audit --no-fund');
  await command(cwd, 'npm run build');
  if (name === 'react' || name === 'vue')
    await command(cwd, 'npx vite build --mode development --outDir dist/dev', { NODE_ENV: 'development' });
  if (name === 'angular') await command(cwd, 'npx ng build --configuration development --output-path dist/dev');
}

function checkSources(): Promise<void> {
  const [first, ...others] = ['vite', 'react', 'vue', 'svelte', 'angular'].map((name) =>
    readFileSync(join(example(name), 'src/datafeed.ts'), 'utf8'),
  );
  for (const other of others) assert.equal(other, first, 'the copies of datafeed.ts differ');
  // The plain JavaScript one has no build that would check its JSDoc types.
  return command(root, 'npx tsc -p test/plain-js.tsconfig.json');
}

/** A server that renders knows @candlespan/react as a client component, and React is not in it. */
function checkPackage(): void {
  const text = (name: string) => readFileSync(join(root, name), 'utf8');
  const component = 'packages/react/dist/react.js';
  assert.match(text(component), /^["']use client["']/);
  assert.ok(text(component).length < 10_000, '@candlespan/react contains something else');
}

/** What loads later is in a chunk of its own: controls show before the chart, and prices before the indicators. */
function checkSplit(): void {
  const laterChunk = (name: string, text: string): string => {
    const assets = join(example(name), 'dist/assets');
    const [chunk, ...others] = readdirSync(assets).filter((file) =>
      readFileSync(join(assets, file), 'utf8').includes(text),
    );
    assert.ok(
      chunk && !others.length && !chunk.startsWith('index-'),
      `${name}: "${text}" is not in one chunk that loads later`,
    );
    return chunk;
  };
  const chart = laterChunk('vite', 'aria-roledescription');
  for (const name of ['vite', 'react', 'vue', 'svelte']) {
    assert.notEqual(
      laterChunk(name, 'The fast length has to be below the slow one'),
      chart,
      `${name}: the chart brings the indicators`,
    );
  }
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };

async function serve(directory: string): Promise<{ url: string; close(): void }> {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    const file = join(directory, path.endsWith('/') ? `${path}index.html` : path);
    try {
      if (!(file + sep).startsWith(join(directory, sep))) throw new Error('outside');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(path === '/favicon.ico' ? 204 : 404).end();
    }
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

interface Target {
  name: string;
  directory: string;
  path?: string;
  /** Counts what the framework does on the page, for the checks that a live price causes nothing. */
  work?: 'react' | 'vue' | 'angular';
  /** Whether it has a component of its own in a panel of the chart. */
  hasPanel?: boolean;
  /** Whether two traders can be picked. */
  hasTraders?: boolean;
}

const TARGETS: Target[] = [
  { name: 'plain-js', directory: root, path: '/examples/plain-js/' },
  { name: 'vite', directory: join(example('vite'), 'dist') },
  { name: 'react', directory: join(example('react'), 'dist'), work: 'react', hasTraders: true },
  {
    name: 'react (development, Strict Mode)',
    directory: join(example('react'), 'dist/dev'),
    work: 'react',
    hasTraders: true,
  },
  { name: 'vue', directory: join(example('vue'), 'dist'), hasTraders: true },
  { name: 'vue (development)', directory: join(example('vue'), 'dist/dev'), work: 'vue', hasTraders: true },
  { name: 'svelte', directory: join(example('svelte'), 'dist'), hasTraders: true },
  { name: 'angular', directory: join(example('angular'), 'dist'), hasPanel: true },
  {
    name: 'angular (development)',
    directory: join(example('angular'), 'dist/dev/browser'),
    work: 'angular',
    hasPanel: true,
  },
];

// Red, green and blue of a rising candle in the examples, of the volume, which is the text color, half of it on the background, and of the SMA.
const DRAWN: Record<string, number[]> = { candles: [45, 212, 191], volume: [129, 129, 133], average: [217, 115, 13] };

async function check(
  browser: Browser,
  { name, directory, path = '/', work, hasPanel, hasTraders }: Target,
): Promise<void> {
  const server = await serve(directory);
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 800 } });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const binance = await fakeBinance(page);
    if (work === 'react') {
      // What React DevTools uses: one call for every commit, in any build.
      await page.addInitScript(() => {
        const state = { work: 0 };
        Object.assign(window, state, {
          __REACT_DEVTOOLS_GLOBAL_HOOK__: {
            supportsFiber: true,
            inject: () => 1,
            checkDCE() {},
            onScheduleFiberRoot() {},
            onCommitFiberRoot: () => (window as unknown as typeof state).work++,
            onCommitFiberUnmount() {},
            onPostCommitFiberRoot() {},
          },
        });
      });
    }

    if (work === 'vue') {
      // What the devtools of Vue use, in development only: it hears of every component that has rendered again.
      await page.addInitScript(() => {
        const state = { work: 0 };
        const emit = (event: string) => event === 'component:updated' && (window as unknown as typeof state).work++;
        Object.assign(window, state, { __VUE_DEVTOOLS_GLOBAL_HOOK__: { emit, on() {}, once() {}, off() {} } });
      });
    }

    await page.goto(server.url + path);
    const state = page.getByRole('status').first();
    const chart = page.locator('[aria-roledescription=chart]');
    const named = (symbol: string, interval: string, price: number) =>
      expect(chart).toHaveAttribute(
        'aria-label',
        `${symbol}, ${interval}, ${price.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      );
    const picture = () =>
      chart.locator('canvas[data-layer=base]').evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
    const drawn = () =>
      chart.locator('canvas[data-layer=base]').evaluate((element, wanted) => {
        const canvas = element as HTMLCanvasElement;
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        const found = new Set<string>();
        for (let i = 0; i < data.length; i += 4) {
          for (const [what, color] of Object.entries(wanted)) {
            // Blending rounds.
            if (color.every((value, channel) => Math.abs(value - data[i + channel]!) <= 2)) found.add(what);
          }
        }
        return [...found].sort();
      }, DRAWN);
    const rows = () =>
      chart
        .locator('[data-part=legend-row]')
        .evaluateAll((all) => all.map((row) => row.firstElementChild!.textContent));

    await expect(state).toHaveText('Live');
    await named('BTCUSDT', '1m', PRICES.BTCUSDT!);
    await expect.poll(drawn, { message: 'what is drawn' }).toEqual(Object.keys(DRAWN).sort());
    assert.deepEqual(await rows(), ['SMA 50', 'Volume']);
    // Strict Mode mounts twice: the first chart is gone before it subscribes.
    assert.deepEqual([binance.sockets(), binance.streams()], [1, ['btcusdt@kline_1m']], 'one subscription');
    await expect(chart).toHaveCount(1);

    // Angular's profiler exists in development builds only.
    if (work === 'angular') {
      await page.evaluate(() => {
        const global = window as unknown as { work: number; ng: { ɵsetProfiler(listener: () => void): void } };
        global.work = 0;
        global.ng.ɵsetProfiler(() => global.work++);
      });
    }
    const done = () => page.evaluate(() => (window as unknown as { work: number }).work);
    const before = work ? await done() : 0;
    const old = await picture();
    for (let step = 1; step <= 5; step++) binance.tick(PRICES.BTCUSDT! + step);
    await named('BTCUSDT', '1m', PRICES.BTCUSDT! + 5);
    await expect.poll(picture, { message: 'the last candle moves' }).not.toBe(old);
    if (work) assert.equal(await done(), before, 'a live price made the framework work');

    binance.disconnect();
    await expect(state).toHaveText('Not live');
    await expect(state).toHaveText('Live');
    assert.deepEqual(
      [binance.sockets(), binance.streams()],
      [1, ['btcusdt@kline_1m']],
      'one subscription after a reconnect',
    );
    // Shows that the counter counts.
    if (work) assert.ok((await done()) > before, 'the counter of the framework never moved');

    await chart
      .locator('canvas')
      .first()
      .evaluate((canvas) => canvas.setAttribute('data-kept', ''));
    binance.requests.length = 0;
    await page.getByLabel('Symbol').selectOption('ETHUSDT');
    await named('ETHUSDT', '1m', PRICES.ETHUSDT!);
    await expect(state).toHaveText('Live');
    await page.waitForTimeout(300);
    // On the connection that was open already. Socket and fetch are two ways to here, so their order can differ.
    const requested = () => binance.requests.splice(0).sort();
    // The second page of klines is the repair after onReconnect, see the rules of the datafeed.
    assert.deepEqual(requested(), [
      'SUBSCRIBE ethusdt@kline_1m',
      'UNSUBSCRIBE btcusdt@kline_1m',
      'exchangeInfo ETHUSDT',
      'klines ETHUSDT 1m',
      'klines ETHUSDT 1m',
    ]);
    assert.deepEqual(binance.streams(), ['ethusdt@kline_1m'], 'the old subscription ended');
    await expect(chart.locator('canvas[data-kept]')).toHaveCount(1);

    // Again: the subscription that update() started has to be as quiet as the first one.
    const switched = work ? await done() : 0;
    for (let step = 1; step <= 5; step++) binance.tick(PRICES.ETHUSDT! + step);
    await named('ETHUSDT', '1m', PRICES.ETHUSDT! + 5);
    if (work) assert.equal(await done(), switched, 'a live price made the framework work after a symbol change');

    await page.getByLabel('Interval').selectOption('1D');
    await named('ETHUSDT', '1D', PRICES.ETHUSDT!);
    await expect(state).toHaveText('Live');
    // Without exchangeInfo: the symbol is known.
    assert.deepEqual(requested(), [
      'SUBSCRIBE ethusdt@kline_1d',
      'UNSUBSCRIBE ethusdt@kline_1m',
      'klines ETHUSDT 1d',
      'klines ETHUSDT 1d',
    ]);

    await page.getByRole('button', { name: 'Hide chart' }).click();
    await expect(chart).toHaveCount(0);
    await expect.poll(() => binance.streams(), { message: 'the subscription ended with the chart' }).toEqual([]);
    // Longer than the first pause before a reconnect.
    await page.waitForTimeout(1500);
    assert.deepEqual(requested(), ['UNSUBSCRIBE ethusdt@kline_1d']);
    await page.getByRole('button', { name: 'Show chart' }).click();
    await named('ETHUSDT', '1D', PRICES.ETHUSDT!);
    await expect(state).toHaveText('Live');
    assert.ok(!requested().includes('socket'), 'the connection stays open for a new chart');

    await page.getByRole('button', { name: 'Indicators', exact: true }).click();
    await page.getByRole('menuitem', { name: 'RSI' }).click();
    await expect.poll(rows).toEqual(['SMA 50', 'Volume', 'RSI 14']);
    const kept = ['SMA 50', 'Volume', 'RSI 14'];
    /** The page and the chart begin with one symbol: the first request is already for that one. */
    const isWhereItWas = async () => {
      await expect.poll(rows).toEqual(kept);
      await named('ETHUSDT', '1D', PRICES.ETHUSDT!);
      assert.deepEqual(
        [await page.getByLabel('Symbol').inputValue(), await page.getByLabel('Interval').inputValue()],
        ['ETHUSDT', '1D'],
      );
      assert.deepEqual(
        requested().filter((request) => /btc/i.test(request)),
        [],
        'a request for the symbol of the page',
      );
    };
    requested();
    await page.getByRole('button', { name: 'Hide chart' }).click();
    await page.getByRole('button', { name: 'Show chart' }).click();
    await isWhereItWas();
    await page.reload();
    await isWhereItWas();
    if (hasTraders) {
      await page.getByLabel('Trader').selectOption('bob');
      await expect.poll(rows, { message: 'the indicators of another trader' }).toEqual(['SMA 50', 'Volume']);
      await named('BTCUSDT', '1m', PRICES.BTCUSDT!);
      requested();
      await page.getByLabel('Trader').selectOption('ann');
      await expect.poll(rows).toEqual(kept);
      await named('ETHUSDT', '1D', PRICES.ETHUSDT!);
    }
    const key = `candlespan/${hasTraders ? 'ann' : 'you'}/chart/main`;
    await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"settings":{"ind'), key);
    await page.reload();
    await expect.poll(rows, { message: 'the indicators after a broken text was saved' }).toEqual(['SMA 50', 'Volume']);
    await expect(state).toHaveText('Live');

    if (hasPanel) {
      const opener = page.getByRole('button', { name: 'Notes', exact: true });
      const notes = page.getByRole('region', { name: 'Notes' });
      await opener.click();
      await expect(notes).toContainText('now at ETHUSDT');
      await page.getByLabel('Symbol').selectOption('BTCUSDT');
      await expect(notes).toContainText('now at BTCUSDT');
      // It keeps its text when it is destroyed: once with the panel, once with the chart.
      for (const [text, close, open] of [
        ['with the panel', () => opener.click(), () => opener.click()],
        [
          'with the chart',
          () => page.getByRole('button', { name: 'Hide chart' }).click(),
          () =>
            page
              .getByRole('button', { name: 'Show chart' })
              .click()
              .then(() => opener.click()),
        ],
      ] as const) {
        await notes.getByRole('textbox').fill(text);
        await close();
        await expect(notes).toHaveCount(0);
        await open();
        await expect(notes.getByRole('textbox')).toHaveValue(text);
      }
      await expect(state).toHaveText('Live');
    }

    // The fixture says that this one is halted.
    await page.getByLabel('Symbol').selectOption('SOLUSDT');
    await expect(state).toHaveText('Failed');
    await expect(page.getByRole('alert')).toHaveText('SOLUSDT is not trading (status BREAK)');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(overflow, 0, 'the page is wider than the phone');
    assert.deepEqual(errors, []);
    console.log(`ok ${name}`);
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`, { cause: error });
  } finally {
    await context.close();
    server.close();
  }
}

/** A chart that cannot draw never calls onChange, so the page has to read `chart.state`. */
async function checkWithoutWebGL({ name, directory, path = '/' }: Target): Promise<void> {
  const server = await serve(directory);
  const browser = await chromium.launch({ args: [...ARGS, '--disable-gpu', '--disable-software-rasterizer'] });
  try {
    const page = await browser.newPage();
    await fakeBinance(page);
    await page.goto(server.url + path);
    const reason = 'WebGL2 is not available in this browser';
    await expect(page.getByRole('status').first()).toHaveText('Failed');
    await expect(page.getByRole('alert')).toHaveText(reason);
    // Another symbol does not help, so the reason stays.
    await page.getByLabel('Symbol').selectOption('ETHUSDT');
    await expect(page.locator('[aria-roledescription=chart]')).toContainText(reason);
    await expect(page.getByRole('status').first()).toHaveText('Failed');
    await expect(page.getByRole('alert')).toHaveText(reason);
    console.log(`ok ${name} without WebGL2`);
  } catch (error) {
    throw new Error(`${name} without WebGL2: ${(error as Error).message}`, { cause: error });
  } finally {
    await browser.close();
    server.close();
  }
}

// The fixture answers all requests, but a preconnect is none and would reach the real server.
const ARGS = ['--host-resolver-rules=MAP *.binance.vision ~NOTFOUND'];
const started = Date.now();
await command(root, 'npm run build');
checkPackage();
await Promise.all([build('vite'), build('react'), build('vue'), build('svelte'), build('angular')]);
await checkSources();
checkSplit();
console.log(`built in ${Math.round((Date.now() - started) / 1000)} s`);

const browser = await chromium.launch({ args: ARGS });
try {
  // Three at a time.
  for (let i = 0; i < TARGETS.length; i += 3) {
    const targets = TARGETS.slice(i, i + 3);
    const results = await Promise.allSettled([
      ...targets.map((each) => check(browser, each)),
      ...targets.map(checkWithoutWebGL),
    ]);
    const failed = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as Error] : []));
    if (failed.length) throw new AggregateError(failed, failed.map((error) => error.message).join('\n\n'));
  }
} finally {
  await browser.close();
}
console.log(`examples passed in ${Math.round((Date.now() - started) / 1000)} s`);
