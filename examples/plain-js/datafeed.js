// A datafeed written out in full. The rules it keeps are in the candlespan README, section "Datafeed".
/** @import { Datafeed, Interval } from '@candlespan/core' */

// Public market data of Binance, no key. Whoever ships this has to check Binance's terms.
const REST = 'https://data-api.binance.vision/api/v3';
const STREAM = 'wss://data-stream.binance.vision/ws';
const /** @type {Interval[]} */ INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1D', '1W'];
// shortcut: a server that answers pings but stops pushing bars goes unnoticed; compare event times if that happens.

// Binance writes days and weeks in lower case.
const code = (/** @type {Interval} */ interval) => interval.replace(/[DW]$/, (unit) => unit.toLowerCase());
const streamName = (/** @type {unknown} */ symbol, /** @type {unknown} */ interval) =>
  `${String(symbol).toLowerCase()}@kline_${interval}`;

// Number('') and Number(null) are 0, which would be a wrong price. The chart rejects NaN.
const price = (/** @type {unknown} */ value) => (typeof value === 'string' && value.trim() ? Number(value) : NaN);

const toBar = (/** @type {number} */ time, /** @type {unknown[]} */ [open, high, low, close, volume]) => ({
  time,
  open: price(open),
  high: price(high),
  low: price(low),
  close: price(close),
  volume: price(volume),
});

// Pass `window`. In an object of your own, `fetch` has to be bound: `window.fetch.bind(window)`.
/** @returns {Datafeed} */
export function createDatafeed(/** @type {{ fetch: typeof fetch, WebSocket: typeof WebSocket }} */ network) {
  async function get(
    /** @type {string} */ path,
    /** @type {Record<string, string>} */ params,
    /** @type {AbortSignal} */ signal,
  ) {
    const response = await network.fetch(`${REST}/${path}?${new URLSearchParams(params)}`, { signal });
    if (!response.ok) throw new Error(`Binance request failed (HTTP ${response.status})`);
    return response.json();
  }
  const live = connection(network.WebSocket);

  return {
    async resolveSymbol(symbol, signal) {
      live.connect(); // before anybody subscribes, because it takes longer than the history
      const info = (await get('exchangeInfo', { symbol }, signal)).symbols[0];
      // A halted pair gets no live bars, so its last price would pass for the current one.
      if (info.status !== 'TRADING') throw new Error(`${symbol} is not trading (status ${info.status})`);
      const filter = info.filters.find(
        (/** @type {{ filterType: string }} */ each) => each.filterType === 'PRICE_FILTER',
      );
      return {
        id: symbol,
        name: symbol,
        tickSize: Number(filter?.tickSize),
        timezone: 'UTC',
        intervals: [...INTERVALS],
      };
    },

    async getBars({ symbol, interval, before, limit }, signal) {
      const /** @type {Record<string, string>} */ params = {
          symbol: symbol.id,
          interval: code(interval),
          limit: String(Math.min(limit, 1000)),
        };
      // endTime is inclusive, `before` is not.
      if (before !== undefined) params.endTime = String(before - 1);
      const /** @type {[number, ...unknown[]][]} */ rows = await get('klines', params, signal);
      return rows.map(([time, ...values]) => toBar(time, values));
    },

    subscribeBars: ({ symbol, interval }, handlers) => live.subscribe(streamName(symbol.id, code(interval)), handlers),
  };
}

/** @typedef {Parameters<Datafeed['subscribeBars']>[1]} Handlers */
// The state is 0, then the id of the message that asked for the stream, then 'live' once the server has answered it.
/** @typedef {{ name: string, charts: Set<Handlers>, state: number | 'live' }} Stream */
/** @typedef {ReturnType<typeof setTimeout>} Timer */

/** One connection for all charts. It stays open while a chart changes its symbol or interval. */
function connection(/** @type {typeof WebSocket} */ Socket) {
  const /** @type {Stream[]} */ streams = []; // also those that no chart needs any more
  let /** @type {WebSocket | undefined} */ socket;
  let /** @type {Timer} */ ping, /** @type {Timer} */ retry, /** @type {Timer} */ idle;
  let pause = 1000,
    lastId = 0;
  // Binance closes a connection that sends more than five messages in a second, and the browser itself sends some.
  let budget = 4;

  /** Returns the id of the message, or 0 if there is nothing to send or it has to wait. */
  function send(/** @type {string} */ method, /** @type {Stream[] | undefined} */ about = undefined) {
    if (about?.length === 0 || !budget || socket?.readyState !== Socket.OPEN) return 0;
    budget--;
    setTimeout(() => {
      budget++;
      update();
    }, 1000);
    socket.send(JSON.stringify({ method, params: about?.map(({ name }) => name), id: ++lastId }));
    return lastId;
  }

  /** Asks for the streams that are missing and ends those that nobody needs. */
  function update() {
    const missing = streams.filter(({ charts, state }) => charts.size && !state);
    const id = send('SUBSCRIBE', missing);
    for (const stream of missing) stream.state = id;
    // After a laptop slept, the old socket looks open. The pings would need 30 s to notice.
    if (id) setTimeout(() => streams.some(({ state }) => state === id) && reconnect(), 5000);
    const unused = streams.filter(({ charts, state }) => !charts.size && state);
    if (send('UNSUBSCRIBE', unused)) for (const stream of unused) stream.state = 0;
  }

  function open() {
    let silent = 0;
    socket = new Socket(STREAM);
    // Always answered: a quiet market sends nothing, and a dead connection often fires no close event.
    ping = setInterval(() => (++silent < 3 ? send('LIST_SUBSCRIPTIONS') : reconnect()), 10_000);
    socket.onopen = update;
    socket.onclose = reconnect;
    socket.onmessage = ({ data }) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        /* unknown, see below */
      }
      const { id, result, k } = message ?? {};
      if (Array.isArray(result)) {
        silent = 0;
        if (streams.some(({ name, state }) => state === 'live' && !result.includes(name))) reconnect();
      } else if (result === null) {
        for (const stream of streams)
          if (stream.state === id) {
            stream.state = 'live';
            // A handler may end any stream, also this one, and start it again.
            for (const chart of stream.charts) if (stream.state === 'live') chart.onReconnect();
          }
      } else {
        const stream = streams.find(({ name }) => name === streamName(k?.s, k?.i));
        // Skipping an unknown message could freeze the price without a word.
        if (!stream) return reconnect();
        pause = 1000;
        // A stream that was just left may still send, but has no charts.
        for (const chart of stream.charts) chart.onBar(toBar(k.t, [k.o, k.h, k.l, k.c, k.v]));
      }
    };
  }

  function close() {
    clearInterval(ping);
    clearTimeout(retry);
    // A closing socket may still deliver.
    if (socket) socket.onopen = socket.onmessage = socket.onclose = null;
    socket?.close();
    socket = undefined;
    for (const stream of streams) stream.state = 0;
  }

  function reconnect() {
    const lost = streams.filter(({ state }) => state === 'live');
    close();
    retry = setTimeout(open, pause);
    pause = Math.min(pause * 2, 30_000);
    for (const { charts } of lost) for (const chart of charts) chart.onDisconnect();
  }

  function closeWhenIdle() {
    clearTimeout(idle);
    idle = setTimeout(() => streams.some(({ charts }) => charts.size) || close(), 10_000);
  }

  function connect() {
    if (!socket) {
      clearTimeout(retry);
      pause = 1000;
      open();
    }
    closeWhenIdle();
  }

  function subscribe(/** @type {string} */ name, /** @type {Handlers} */ chart) {
    chart.onDisconnect(); // until the server has confirmed the stream
    const /** @type {Stream} */ stream = streams.find((each) => each.name === name) ?? {
        name,
        charts: new Set(),
        state: 0,
      };
    if (!streams.includes(stream)) streams.push(stream);
    stream.charts.add(chart);
    connect();
    update();
    // Another chart has it already. The history of this one may miss a bar, and onReconnect makes it look.
    if (stream.state === 'live') chart.onReconnect();
    return () => {
      stream.charts.delete(chart);
      update();
      closeWhenIdle();
    };
  }

  return { connect, subscribe };
}
