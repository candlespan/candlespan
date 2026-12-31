// examples/websocket/datafeed.ts with a chart, against a server that this test plays.
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import type { Bar } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { open } from './chart-setup.ts';

const SERVER = 'https://prices.example';
const legend = (page: Page) => page.locator('[data-part=legend]');

/** A chart of this server. `bars` is what it has, `sockets` are those that a chart has opened. */
async function openChart(page: Page, address = SERVER) {
  const server = { bars: generateBars(200), sockets: [] as WebSocketRoute[], asked: [] as string[] };
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`${SERVER}/symbols/*`, (route) =>
    route.fulfill({ headers, json: { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] } }),
  );
  await page.route(`${SERVER}/bars?*`, (route) => {
    const { searchParams } = new URL(route.request().url());
    server.asked.push(searchParams.toString());
    const before = Number(searchParams.get('before') ?? Infinity);
    return route.fulfill({
      headers,
      json: server.bars.filter(({ time }) => time < before).slice(-Number(searchParams.get('limit'))),
    });
  });
  await page.routeWebSocket(/^wss:\/\/prices\.example\/live/, (socket) => void server.sockets.push(socket));
  await open(page);
  await page.evaluate(async (server) => {
    const { createDatafeed } = (await import(
      '/examples/websocket/datafeed.ts' as string
    )) as typeof import('../../examples/websocket/datafeed.ts');
    window.chart = window.harness.mount({
      chart: { symbol: 'ACME', interval: '1m', datafeed: createDatafeed(server) },
    });
  }, address);
  await expect.poll(() => server.sockets.length).toBe(1);
  return server;
}
const send = (socket: WebSocketRoute, message: object) => socket.send(JSON.stringify(message));
const isLive = (page: Page) => page.evaluate(() => window.chart.chart.state.live);
const next = (bar: Bar, close: number): Bar => ({
  time: bar.time + 60_000,
  open: close,
  high: close,
  low: close,
  close,
});

test('not live until the server is ready, and what was missed while the connection was down is there after it', async ({
  page,
}) => {
  const server = await openChart(page);
  await expect(legend(page)).toContainText('Close');
  await expect(page.getByRole('status')).toHaveText('Not live');
  send(server.sockets[0]!, { type: 'ready' });
  await expect.poll(() => isLive(page)).toBe(true);
  send(server.sockets[0]!, { type: 'bar', bar: { ...server.bars.at(-1)!, high: 777, close: 777 } });
  await expect(legend(page)).toContainText('Close 777.00');
  expect(server.asked[0]).toBe('symbol=ACME&interval=1m&limit=1000');

  await server.sockets[0]!.close();
  await expect(page.getByRole('status')).toHaveText('Not live');
  // Three bars that no message tells of.
  for (const close of [50, 51, 52]) {
    server.bars.push(next(server.bars.at(-1)!, close));
  }
  await expect.poll(() => server.sockets.length).toBe(2);
  expect(await isLive(page)).toBe(false);
  send(server.sockets[1]!, { type: 'ready' });
  await expect.poll(() => isLive(page)).toBe(true);
  await expect(legend(page)).toContainText('Close 52.00');
  const closes = await page.evaluate(() =>
    (window.chart.chart as unknown as { loader: { bars: Bar[] } }).loader.bars.slice(-3).map(({ close }) => close),
  );
  expect(closes).toEqual([50, 51, 52]);
});

test('an address with a slash at its end is the same server', async ({ page }) => {
  const server = await openChart(page, `${SERVER}/`);
  send(server.sockets[0]!, { type: 'ready' });
  await expect.poll(() => isLive(page)).toBe(true);
  await expect(legend(page)).toContainText('Close');
});

test('a connection that says nothing for 15 seconds, or something that nobody can read, is replaced. Without a chart there is none', async ({
  page,
}) => {
  await page.clock.install();
  const server = await openChart(page);
  send(server.sockets[0]!, { type: 'ready' });
  await expect.poll(() => isLive(page)).toBe(true);
  await page.clock.runFor(14_000);
  send(server.sockets[0]!, { type: 'ping' });
  await page.evaluate(() => {}); // the message has come
  await page.clock.runFor(14_000);
  expect(await isLive(page)).toBe(true);
  await page.clock.runFor(1500);
  expect(await isLive(page)).toBe(false);
  await page.clock.runFor(1000);
  await expect.poll(() => server.sockets.length).toBe(2);

  send(server.sockets[1]!, { type: 'ready' });
  await expect.poll(() => isLive(page)).toBe(true);
  server.sockets[1]!.send('?');
  await expect.poll(() => isLive(page)).toBe(false);

  await page.evaluate(() => window.chart.chart.destroy());
  await page.clock.runFor(120_000);
  expect(server.sockets.length).toBe(2);
});
