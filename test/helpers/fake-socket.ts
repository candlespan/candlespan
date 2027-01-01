/** A WebSocket that the test drives. */
export class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  readyState = 0;
  closed = false;
  readonly sent: string[] = [];
  readonly url: string;

  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  message(data: unknown): void {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }
}

export const lastSocket = () => FakeSocket.all.at(-1)!;

/** A kline message of Binance's stream. */
export const kline = (change: object = {}) => ({
  e: 'kline',
  k: { s: 'BTCUSDT', i: '1m', t: 60_000, o: '1', h: '3', l: '0.5', c: '2', v: '7', ...change },
});

/** What Binance answers to a request on a connection with these streams. Compared with the real server on 2026-12-24. */
export function binanceAnswer(streams: Set<string>, request: string): string {
  const { method, params, id } = JSON.parse(request) as { method: string; params?: string[]; id: number };
  if (method === 'LIST_SUBSCRIPTIONS') {
    return JSON.stringify({ result: [...streams], id });
  }
  for (const stream of params!) {
    if (method === 'SUBSCRIBE') {
      streams.add(stream);
    } else {
      streams.delete(stream);
    }
  }
  return JSON.stringify({ result: null, id });
}
