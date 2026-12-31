// The answers of Binance that test/examples.ts and the spec of the example page give instead of the real one.
import type { Page, WebSocketRoute } from '@playwright/test';
import { binanceAnswer } from './helpers/fake-socket.ts';

/** The last close of each symbol of the examples. */
export const PRICES: Record<string, number> = { BTCUSDT: 60_000, ETHUSDT: 3000, SOLUSDT: 150 };

const STEPS: Record<string, number> = { '1m': 60_000, '15m': 900_000, '1h': 3_600_000, '1d': 86_400_000 };

const pairOf = (symbol: string) => ({
  symbol,
  status: symbol === 'SOLUSDT' ? 'BREAK' : 'TRADING',
  baseAsset: symbol.slice(0, -4),
  quoteAsset: symbol.slice(-4),
  filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01000000' }],
});

export async function fakeBinance(page: Page) {
  const requests: string[] = [];
  const connections = new Map<WebSocketRoute, Set<string>>(); // with the streams of each
  const now = Date.now();
  const newest = (step: number) => Math.floor(now / step) * step;

  await page.route('https://data-api.binance.vision/**', (route) => {
    const url = new URL(route.request().url());
    const params = url.searchParams;
    const symbol = params.get('symbol') ?? 'of all';
    const headers = { 'access-control-allow-origin': '*' };
    if (url.pathname.endsWith('/exchangeInfo')) {
      requests.push(`exchangeInfo ${symbol}`);
      const symbols = params.has('symbol') ? [symbol] : Object.keys(PRICES);
      return route.fulfill({ headers, json: { symbols: symbols.map(pairOf) } });
    }
    const interval = params.get('interval')!;
    requests.push(`klines ${symbol} ${interval}`);
    const step = STEPS[interval]!;
    const price = PRICES[symbol]!;
    const limit = Number(params.get('limit'));
    const end =
      newest(step) -
      (params.has('endTime') ? Math.ceil((newest(step) - Number(params.get('endTime'))) / step) * step : 0);
    const rows = Array.from({ length: limit }, (_, i) => {
      const time = end - (limit - 1 - i) * step;
      // A wave that closes at the price in the newest bar.
      const at = (index: number) => price * (1 + 0.002 * Math.sin((index - newest(step) / step) / 6));
      const open = at(time / step - 1);
      const close = at(time / step);
      return [
        time,
        ...[open, Math.max(open, close) * 1.0005, Math.min(open, close) * 0.9995, close, 1].map((value) =>
          value.toFixed(2),
        ),
      ];
    });
    return route.fulfill({ headers, json: rows });
  });

  // The example page has a connection for each stream, with its name in the address.
  await page.routeWebSocket(/^wss:\/\/data-stream\.binance\.vision\/ws/, (socket) => {
    const streams = new Set(new URL(socket.url()).pathname.split('/').slice(2));
    requests.push('socket');
    connections.set(socket, streams);
    socket.onMessage((data) => {
      const { method, params } = JSON.parse(String(data)) as { method: string; params?: string[] };
      if (params) {
        requests.push(`${method} ${params}`);
      }
      socket.send(binanceAnswer(streams, String(data)));
    });
    socket.onClose(() => {
      connections.delete(socket);
      void socket.close();
    });
  });

  return {
    requests,
    sockets: () => connections.size,
    streams: () => [...connections.values()].flatMap((streams) => [...streams]),
    /** A new state of the newest bar of every subscription. */
    tick(close: number) {
      for (const [socket, streams] of connections) {
        for (const stream of streams) {
          const [name, interval] = stream.split('@kline_') as [string, string];
          const k = {
            t: newest(STEPS[interval]!),
            s: name.toUpperCase(),
            i: interval,
            o: `${close - 1}`,
            h: `${close + 1}`,
            l: `${close - 2}`,
            c: `${close}`,
            v: '1',
          };
          socket.send(JSON.stringify({ e: 'kline', k }));
        }
      }
    },
    disconnect() {
      for (const socket of connections.keys()) {
        void socket.close();
      }
      connections.clear();
    },
  };
}
