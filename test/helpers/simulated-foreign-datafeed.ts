import type { ForeignDatafeed, ForeignPeriod, ForeignSymbol } from '../../src/tradingview.ts';
import type { Bar } from '../../src/types.ts';

interface Listener {
  onTick(bar: Bar): void;
  onReset(): void;
  losing: number; // ticks until somebody notices that its connection is down
  heard: boolean; // got a tick since it subscribed
}

/** A request that waits for its answer. */
export interface Reply {
  /** With the bars of now, or with those of the moment of the request. */
  answer(early?: boolean): void;
  fail(): void;
}

/** A market that moves tick by tick. */
export class SimulatedForeignDatafeed implements ForeignDatafeed {
  readonly past: Bar[]; // up to now, the last one may be open
  readonly listeners = new Map<string, Listener>();
  cap = Infinity; // the newest bars of a window that fit into one answer
  running = 0; // requests without an answer
  reply: (reply: Reply) => void;
  private readonly symbol: ForeignSymbol;

  constructor(past: Bar[], symbol: ForeignSymbol, reply: (reply: Reply) => void = ({ answer }) => answer()) {
    this.past = past;
    this.symbol = symbol;
    this.reply = reply;
  }

  onReady(callback: (config: object) => void): void {
    callback({});
  }

  resolveSymbol(_name: string, onResolve: (symbol: ForeignSymbol) => void): void {
    onResolve(this.symbol);
  }

  getBars(
    _symbol: ForeignSymbol,
    _resolution: string,
    { from, to }: ForeignPeriod,
    onResult: (bars: Bar[], meta: { noData: boolean }) => void,
    onError: (reason: string) => void,
  ): void {
    const read = () => this.past.filter((bar) => bar.time >= from * 1000 && bar.time < to * 1000).slice(-this.cap);
    const atRequest = read();
    this.running++;
    this.reply({
      answer: (early = false) => {
        this.running--;
        const bars = early ? atRequest : read();
        onResult(bars, { noData: !bars.length });
      },
      fail: () => {
        this.running--;
        onError('busy');
      },
    });
  }

  subscribeBars(
    _symbol: ForeignSymbol,
    _resolution: string,
    onTick: (bar: Bar) => void,
    id: string,
    onReset: () => void,
  ): void {
    this.listeners.set(id, { onTick, onReset, losing: 0, heard: false });
  }

  unsubscribeBars(id: string): void {
    this.listeners.delete(id);
  }

  /** A bar replaces the one with the same time, also an earlier one. */
  tick(bar: Bar): void {
    let index = this.past.length;
    while (index > 0 && this.past[index - 1]!.time >= bar.time) {
      index--;
    }
    this.past.splice(index, this.past[index]?.time === bar.time ? 1 : 0, bar);
    for (const listener of [...this.listeners.values()]) {
      if (listener.losing) {
        continue;
      }
      listener.heard = true;
      listener.onTick(bar);
    }
  }

  /** The connection of every listener is down for some bars, and comes back. */
  outage(bars: readonly Bar[]): void {
    for (const listener of this.listeners.values()) {
      listener.losing = 1;
    }
    for (const bar of bars) {
      this.tick(bar);
    }
    for (const listener of [...this.listeners.values()]) {
      listener.losing = 0;
      listener.onReset();
    }
  }
}
