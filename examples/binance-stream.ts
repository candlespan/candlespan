import type { Bar, Datafeed } from '../src/types.ts';
import { binanceInterval, toBar } from './binance-wire.ts';

const STREAM = 'wss://data-stream.binance.vision/ws';
// Any request with an answer: a quiet market sends nothing, and a dead connection often fires no close event.
const PING = '{"method":"LIST_SUBSCRIPTIONS","id":1}';
const PING_MS = 10_000;
// shortcut: a server that answers pings but stops pushing bars goes unnoticed; compare event times if that happens.

/** Live bars over one socket per subscription, reconnected after 1, 2, 4, 8, 16, then every 30 seconds. */
export function binanceStream(Socket: typeof WebSocket): Datafeed['subscribeBars'] {
  return ({ symbol, interval }, handlers) => {
    const code = binanceInterval(interval);
    const url = `${STREAM}/${symbol.id.toLowerCase()}@kline_${code}`;
    let socket: WebSocket;
    let ping: ReturnType<typeof setInterval>;
    let retry: ReturnType<typeof setTimeout>;
    let delay = 1000;
    // Until the first socket is open there is no live data, and a connection can hang without ever failing.
    let lost = true;

    const close = () => {
      clearInterval(ping);
      // A closing socket may still deliver.
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
    };

    const drop = () => {
      close();
      // Before the handler, which may unsubscribe and has to cancel this.
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30_000);
      if (lost) {
        return;
      }
      lost = true;
      handlers.onDisconnect();
    };

    const read = (data: string): Bar | 'reply' | null => {
      try {
        const message = JSON.parse(data);
        if (message.id === 1) {
          return 'reply';
        }
        const { e, k } = message;
        if (e !== 'kline' || k.s !== symbol.id || k.i !== code) {
          return null;
        }
        const bar = toBar(k.t, k.o, k.h, k.l, k.c, k.v);
        return Object.values(bar).every(Number.isFinite) ? bar : null;
      } catch {
        return null;
      }
    };

    const connect = () => {
      let silent = 0;
      socket = new Socket(url);
      ping = setInterval(() => {
        if (++silent >= 3) {
          return drop();
        }
        if (socket.readyState === 1) {
          socket.send(PING);
        }
      }, PING_MS);
      socket.onopen = () => {
        if (!lost) {
          return;
        }
        lost = false;
        handlers.onReconnect();
      };
      socket.onclose = drop;
      socket.onmessage = ({ data }) => {
        silent = 0;
        const bar = read(data);
        if (bar === 'reply') {
          return;
        }
        // Skipping it could freeze the price without a word, so the chart is told that it is not live.
        if (!bar) {
          console.warn('binance: unreadable stream message, reconnecting', data);
          return drop();
        }
        delay = 1000;
        handlers.onBar(bar);
      };
    };

    // Before connecting, so that a handler that throws leaves no socket behind.
    handlers.onDisconnect();
    connect();
    return () => {
      clearTimeout(retry);
      close();
    };
  };
}
