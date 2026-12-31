import type { Bar, Datafeed, SymbolInfo } from '../../src/types.ts';

type Handlers = Parameters<Datafeed['subscribeBars']>[1];

// No Node imports here: a browser test page imports this file.
export class FakeDatafeed implements Datafeed {
  calls: string[] = [];
  info: SymbolInfo = { id: 'AAPL', name: 'AAPL', tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1m', '1h', '1D'] };
  pages: (Bar[] | Error | Promise<Bar[]>)[] = []; // one per getBars call; then the newest one of this symbol again, and nothing older
  private newest: Bar[] | Promise<Bar[]> = [];
  signals: AbortSignal[] = [];
  handlers: Handlers[] = []; // one per subscription, so a test can use an old one
  /** Whether its last bar comes again right after a subscription. In a quiet market a chart asks for a second page. */
  trades = false;

  resolveSymbol(symbol: string, signal: AbortSignal): Promise<SymbolInfo> {
    this.calls.push(`resolve ${symbol}`);
    this.signals.push(signal);
    this.newest = [];
    return Promise.resolve(this.info);
  }

  getBars({ before }: { before?: number }, signal: AbortSignal): Promise<Bar[]> {
    this.calls.push(before === undefined ? 'bars latest' : `bars before ${before}`);
    this.signals.push(signal);
    const page = this.pages.shift() ?? (before === undefined ? this.newest : []);
    if (page instanceof Error) {
      return Promise.reject(page);
    }
    if (before === undefined) {
      this.newest = page;
    }
    return Promise.resolve(page);
  }

  subscribeBars(_request: unknown, handlers: Handlers): () => void {
    this.calls.push('subscribe');
    this.handlers.push(handlers);
    if (this.trades) {
      void Promise.resolve(this.newest).then((bars) => bars.length && handlers.onBar(bars.at(-1)!));
    }
    return () => void this.calls.push('unsubscribe');
  }

  emit(bar: Bar): void {
    this.handlers.at(-1)!.onBar(bar);
  }

  disconnect(): void {
    this.handlers.at(-1)!.onDisconnect();
  }

  reconnect(): void {
    this.handlers.at(-1)!.onReconnect();
  }
}
