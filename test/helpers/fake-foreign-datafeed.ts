import type { ForeignDatafeed, ForeignHistoryMeta, ForeignPeriod, ForeignSymbol } from '../../src/tradingview.ts';
import type { Bar } from '../../src/types.ts';

type OnResult = (bars: Bar[], meta?: ForeignHistoryMeta) => void;
type Answer = [Bar[], ForeignHistoryMeta?] | ((onResult: OnResult, onError: (reason: string) => void) => void);

export class FakeForeignDatafeed implements ForeignDatafeed {
  calls: string[] = [];
  supported = ['1', '60', '1D'];
  symbol: ForeignSymbol = { name: 'AAPL', minmov: 1, pricescale: 100, timezone: 'Etc/UTC', has_intraday: true };
  answers: Answer[] = []; // one per getBars call; then empty answers
  requests: { symbol: ForeignSymbol; resolution: string; period: ForeignPeriod }[] = [];
  subscriptions: { symbol: ForeignSymbol; resolution: string; onTick(bar: Bar): void; id: string; onReset(): void }[] =
    [];
  unsubscribed: string[] = [];

  onReady(callback: Parameters<ForeignDatafeed['onReady']>[0]): void {
    this.calls.push('ready');
    queueMicrotask(() => callback({ supported_resolutions: this.supported }));
  }

  resolveSymbol(name: string, onResolve: (symbol: ForeignSymbol) => void, _onError: (reason: string) => void): void {
    this.calls.push(`resolve ${name}`);
    onResolve(this.symbol);
  }

  getBars(
    symbol: ForeignSymbol,
    resolution: string,
    period: ForeignPeriod,
    onResult: OnResult,
    onError: (reason: string) => void,
  ): void {
    this.calls.push('bars');
    this.requests.push({ symbol, resolution, period });
    const answer = this.answers.shift() ?? [[]];
    if (typeof answer === 'function') {
      answer(onResult, onError);
    } else {
      onResult(...answer);
    }
  }

  subscribeBars(
    symbol: ForeignSymbol,
    resolution: string,
    onTick: (bar: Bar) => void,
    id: string,
    onReset: () => void,
  ): void {
    this.calls.push('subscribe');
    this.subscriptions.push({ symbol, resolution, onTick, id, onReset });
  }

  unsubscribeBars(id: string): void {
    this.calls.push('unsubscribe');
    this.unsubscribed.push(id);
  }
}
