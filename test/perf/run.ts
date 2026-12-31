// Usage: node test/perf/run.ts <page> <chromium|firefox|safari> [charts]
import { chromium, firefox } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const [page, browser, charts = '4'] = process.argv.slice(2);
if (!page || !['chromium', 'firefox', 'safari'].includes(browser ?? '')) {
  console.error('usage: node test/perf/run.ts <page> <chromium|firefox|safari> [charts]');
  process.exit(1);
}

setTimeout(() => {
  console.error('no result within 120 seconds');
  process.exit(1);
}, 120_000).unref();

let resolve: (body: string) => void;
const result = new Promise<string>((done) => (resolve = done));
// A benchmark tab left open must not reload itself or answer a later run.
const run = String(Date.now());
const server = await createServer({
  // Without it the server gives the pages the slower build of Lightweight Charts that is for development.
  resolve: {
    alias: [
      {
        find: /^lightweight-charts$/,
        replacement: fileURLToPath(
          new URL('../../node_modules/lightweight-charts/dist/lightweight-charts.production.mjs', import.meta.url),
        ),
      },
    ],
  },
  server: { port: 5200 + Math.floor(Math.random() * 500), hmr: false },
  plugins: [
    {
      name: 'result',
      configureServer({ middlewares }) {
        middlewares.use('/result', (request, response) => {
          let body = '';
          request.on('data', (chunk) => (body += chunk));
          request.on('end', () => {
            response.end();
            if (request.url!.includes(`run=${run}`)) {
              resolve(body);
            }
          });
        });
      },
    },
  ],
});
await server.listen();

const url = `${server.resolvedUrls!.local[0]}test/perf/${page}.html?browser=${browser}&charts=${charts}&run=${run}`;
let close: () => unknown;
if (browser === 'safari') {
  execFileSync('open', ['-a', 'Safari', url]);
  execFileSync('osascript', ['-e', 'tell application "Safari" to activate'], { timeout: 5000 });
  // Closes only the tab with this run's unique URL.
  close = () =>
    execFileSync(
      'osascript',
      ['-e', `tell application "Safari" to close (every tab of every window whose URL is "${url}")`],
      { timeout: 5000 },
    );
} else {
  // The chart benchmark is defined at 1600x900 and a pixel density of 2, whatever screen this runs on.
  const args =
    ['chart', 'versus'].includes(page) && browser === 'chromium'
      ? ['--force-device-scale-factor=2', '--window-size=1600,1000']
      : [];
  const firefoxUserPrefs = { ...(page === 'versus' && { 'layout.css.devPixelsPerPx': '2' }) };
  const instance = await (browser === 'chromium' ? chromium : firefox).launch({
    headless: false,
    args,
    firefoxUserPrefs,
  });
  const tab = await instance.newPage({ viewport: null });
  await tab.goto(url);
  await tab.bringToFront();
  close = () => instance.close();
}

// The server keeps the event loop alive until the result arrives.
const body = await result;
// A page that has not measured what it should says why.
const { error: failure } = JSON.parse(body) as { error?: string };
if (failure) {
  console.error(failure);
} else {
  console.log(body);
}
try {
  await close();
} catch (error) {
  console.error(`could not close the benchmark tab: ${String(error)}`);
}
await server.close();
process.exit(failure ? 1 : 0);
