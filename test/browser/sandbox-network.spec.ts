// What the policy of the file closes, with real servers that listen. The same tries in a file without it are the control: there the
// servers hear them, so a silence in the real one means something.
import { expect, test, type Page } from '@playwright/test';
import { startServers, type TestServers } from './sandbox/server.ts';
import type {} from './sandbox/host.ts';
import type {} from './sandbox/raw-page.ts';

test.use({ ignoreHTTPSErrors: true });

let servers: TestServers;
test.beforeAll(async () => void (servers = await startServers({ none: {} })));
test.afterAll(() => servers.close());

async function tryAll(page: Page, file: 'raw' | 'open') {
  const { page: from, other, heard } = servers;
  await page.goto(`${from}/case/none/host.html`);
  expect(await page.evaluate((url) => window.sandboxHost.open(url), `${from}/case/none/${file}.html`)).toBe('hello');
  const [forWorker, forFrame] = [await servers.udp(), await servers.udp()];
  const start = heard.length;
  const inside = page.frames()[1]!;
  const results = await inside.evaluate(([worker, frame]) => window.rawTries(worker, frame), [
    { base: `${other}/worker/`, page: `${from}/case/none/host.html`, udp: forWorker.port },
    { base: `${other}/frame/`, page: '', udp: forFrame.port },
  ] as const);
  // Some come only now.
  await page.waitForTimeout(1000);
  const heardBy = (who: string) =>
    [
      ...new Set(
        heard
          .slice(start)
          .filter((url) => url.startsWith(`/${who}/`))
          .map((url) => url.split('/')[2]!),
      ),
    ].sort();
  return {
    ...results,
    heard: { worker: heardBy('worker'), frame: heardBy('frame') },
    packets: { worker: forWorker.packets(), frame: forFrame.packets() },
    workerPackets: forWorker.packets,
    /** What gave anything at all in a Worker. */
    works: Object.keys(results.worker)
      .filter((name) => !/^(threw|no answer)/.test(results.worker[name]!))
      .sort(),
  };
}

const TEXT_AS_CODE = ['Function', 'WebAssembly', 'eval', 'setTimeout with a text'];

test('with the policy the servers hear nothing', async ({ page, browserName }) => {
  const { worker, heard, packets, works } = await tryAll(page, 'raw');
  expect(Object.keys(worker)).toHaveLength(38);
  expect(heard).toEqual({ worker: [], frame: [] });
  expect(packets.worker).toBe(0);
  // One hole of the browsers, of the iframe and not of a Worker: no script runs there.
  if (browserName === 'firefox') {
    expect(packets.frame).toBe(0);
  } else {
    expect(packets.frame).toBeGreaterThan(0);
  }
  // They can be called, and nothing comes of it.
  expect(works).toEqual(['BroadcastChannel', 'Notification']);
});

test('without the policy they hear them, and text becomes code', async ({ page, browserName }) => {
  const { worker, heard, workerPackets, works } = await tryAll(page, 'open');
  const inAll = [
    'events',
    'fetch-keepalive',
    'fetch-no-cors',
    'fetch?data=1',
    'import.js',
    'nested-fetch',
    'nested-scripts.js',
    'scripts.js',
    'socket',
    'xhr',
    'xhr-sync',
  ];
  expect(heard.worker).toEqual(expect.arrayContaining(inAll));
  expect(heard.frame).toEqual(
    expect.arrayContaining([
      'beacon',
      'fetch',
      'font.woff',
      'frame.html',
      'image.png',
      'preload.js',
      'script.js',
      'sheet.css',
      'video.mp4',
    ]),
  );
  // Chromium has no WebTransport in such a Worker, and WebKit has it on macOS but not on Linux.
  if (browserName === 'firefox') {
    expect(worker.WebTransport).toBe('no answer');
  }
  if (worker.WebTransport !== 'threw ReferenceError') {
    await expect.poll(workerPackets, { timeout: 15_000 }).toBeGreaterThan(0);
  }
  expect(works).toEqual(expect.arrayContaining(TEXT_AS_CODE));
});

test('the iframe can go to another address only where the page allows that address', async ({ page }) => {
  const { page: from, other, heard } = servers;
  const go = async () => {
    await page.goto(`${from}/case/none/host.html`);
    await page.evaluate((url) => window.sandboxHost.open(url), `${from}/case/none/raw.html`);
    await page.frames()[1]!.evaluate((url) => void (location.href = url), `${other}/navigate.html`);
    await page.waitForTimeout(500);
    return heard.filter((url) => url === '/navigate.html').length;
  };
  expect(await go()).toBe(1);
  // As the docs ask for: `frame-src` with the own address alone.
  await page.route('**/case/none/host.html', async (route) => {
    const response = await route.fetch();
    return route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': "frame-src 'self'" },
    });
  });
  expect(await go()).toBe(1);
});
