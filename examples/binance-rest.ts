import type { Datafeed, Interval } from '../src/types.ts';
import { binanceRequest } from './binance-request.ts';
import { binanceInterval, toBar } from './binance-wire.ts';

// Binance has the same intervals for every symbol and no request that lists them.
export const BINANCE_INTERVALS: readonly Interval[] = [
  '1s',
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '8h',
  '12h',
  '1D',
  '3D',
  '1W',
  '1M',
];

/** Symbols and history. */
export function binanceRest(fetch: typeof globalThis.fetch): Pick<Datafeed, 'resolveSymbol' | 'getBars'> {
  const request = binanceRequest(fetch);

  return {
    async resolveSymbol(name, signal) {
      const symbol = name.trim().toUpperCase();
      const unknown = `Unknown symbol "${symbol}"`;
      // Binance sends no CORS header with HTTP 400, so only the list of all prices says that a symbol does not exist.
      const explain = async (error: unknown): Promise<never> => {
        const list = await request('ticker/price', {}, signal).catch(() => null);
        throw Array.isArray(list) && !list.some((each) => each.symbol === symbol) ? new Error(unknown) : error;
      };
      const body = (await request('exchangeInfo', { symbol }, signal, unknown).catch(explain)) as {
        symbols?: { symbol: string; status: string; filters: { filterType: string; tickSize?: string }[] }[];
      };
      const info = body.symbols?.[0];
      if (!info) {
        throw new Error(unknown);
      }
      // A halted pair gets no live bars, so its last price would pass for the current one.
      if (info.status !== 'TRADING') {
        throw new Error(`"${info.symbol}" is not trading (status ${info.status})`);
      }
      return {
        id: info.symbol,
        name: info.symbol,
        tickSize: Number(info.filters.find((filter) => filter.filterType === 'PRICE_FILTER')?.tickSize),
        timezone: 'UTC',
        intervals: [...BINANCE_INTERVALS],
      };
    },

    async getBars({ symbol, interval, before, limit }, signal) {
      const rows = await request(
        'klines',
        {
          symbol: symbol.id,
          interval: binanceInterval(interval),
          limit: String(Math.min(limit, 1000)),
          // endTime is inclusive, `before` is not.
          ...(before !== undefined && { endTime: String(before - 1) }),
        },
        signal,
      );
      if (!Array.isArray(rows)) {
        throw new Error('Binance sent klines that are not a list');
      }
      return rows.map((row: unknown[]) => toBar(row?.[0], row?.[1], row?.[2], row?.[3], row?.[4], row?.[5]));
    },
  };
}
