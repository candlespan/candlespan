// A datafeed for a server of your own: history over HTTP, live bars over a WebSocket, and a new connection when one is lost.
//
// What it expects of the server:
//   GET /symbols/ACME                                the SymbolInfo of ACME
//   GET /bars?symbol=ACME&interval=1m&limit=1000     the newest bars, oldest first, also the open one. With `before` only older ones
//   WebSocket /live?symbol=ACME&interval=1m          {"type":"ready"} once it follows the symbol, then {"type":"bar","bar":{...}}
//                                                    for every change, and {"type":"ping"} every 5 seconds
//
// Each chart has a socket of its own. In ../vite/src/datafeed.ts all charts share one.
import type { Bar, Datafeed, LiveHandlers, SymbolInfo } from '@candlespan/core';

/** Without any message for so long the connection is dead, also when the browser has not noticed yet. */
const SILENCE = 15_000;

/** `server` is an address such as `https://prices.example`. */
export function createDatafeed(server: string): Datafeed {
  const base = server.replace(/\/+$/, ''); // `https://prices.example/` is the same server
  async function get<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(base + path, { signal, cache: 'no-store' }).catch(() => null);
    // Traders read this text on the chart.
    if (!response?.ok) {
      throw new Error('No prices at the moment');
    }
    return response.json() as Promise<T>;
  }

  return {
    resolveSymbol: (symbol, signal) => get<SymbolInfo>(`/symbols/${encodeURIComponent(symbol)}`, signal),

    getBars({ symbol, interval, before, limit }, signal) {
      const query = new URLSearchParams({ symbol: symbol.id, interval, limit: String(limit) });
      if (before !== undefined) {
        query.set('before', String(before));
      }
      return get<Bar[]>(`/bars?${query}`, signal);
    },

    subscribeBars({ symbol, interval }, handlers) {
      const query = new URLSearchParams({ symbol: symbol.id, interval });
      return follow(`${base.replace(/^http/, 'ws')}/live?${query}`, handlers);
    },
  };
}

/** Keeps a connection until the function that it returns is called. */
function follow(url: string, { onBar, onDisconnect, onReconnect }: LiveHandlers): () => void {
  let socket: WebSocket;
  let timer: ReturnType<typeof setTimeout>;
  let pause = 1000;

  function open() {
    socket = new WebSocket(url);
    socket.onclose = lost; // also after an error
    socket.onmessage = ({ data }) => {
      listen();
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return lost(); // to skip it could leave an old price on the chart
      }
      if (message.type === 'bar') {
        onBar(message.bar);
      }
      if (message.type === 'ready') {
        pause = 1000;
        onReconnect(); // the chart is live again once it has asked `getBars` for what it has missed
      }
    };
    listen();
  }

  function listen() {
    clearTimeout(timer);
    timer = setTimeout(lost, SILENCE);
  }

  function lost() {
    close();
    timer = setTimeout(open, pause);
    pause = Math.min(pause * 2, 30_000);
    onDisconnect(); // the chart says "Not live"
  }

  function close() {
    clearTimeout(timer);
    socket.onclose = socket.onmessage = null;
    socket.close();
  }

  onDisconnect(); // until the server is ready
  open();
  return close;
}
