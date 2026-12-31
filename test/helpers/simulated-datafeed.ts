import type { Bar, BarsRequest, Datafeed, LiveHandlers, LiveRequest, SymbolInfo } from '../../src/types.ts';
import type { Reply } from './simulated-foreign-datafeed.ts';

interface Listener {
  readonly handlers: LiveHandlers;
  losing: number; // ticks until its connection is back
  heardFrom: number; // time of the first tick since it subscribed
}

/** A market that moves tick by tick, seen through a datafeed as a broker writes one. */
export class SimulatedDatafeed implements Datafeed {
  readonly past: Bar[]; // up to now, the last one may be open
  readonly listeners = new Set<Listener>();
  cap = Infinity; // bars that fit into one answer
  reply: (reply: Reply) => void;
  readonly symbols: SymbolInfo[] = []; // that calls got
  private readonly info: SymbolInfo;

  constructor(past: Bar[], info: SymbolInfo, reply: (reply: Reply) => void = ({ answer }) => answer()) {
    this.past = past;
    this.info = info;
    this.reply = reply;
  }

  resolveSymbol(): Promise<SymbolInfo> {
    return Promise.resolve(this.info);
  }

  getBars({ symbol, before = Infinity, limit }: BarsRequest): Promise<Bar[]> {
    this.symbols.push(symbol);
    const read = () => this.past.filter(({ time }) => time < before).slice(-Math.min(limit, this.cap));
    const atRequest = read();
    return new Promise((resolve, reject) => {
      this.reply({
        answer: (early = false) => resolve(early ? atRequest : read()),
        fail: () => reject(new Error('busy')),
      });
    });
  }

  // Taken apart, as many datafeeds do it.
  subscribeBars({ symbol }: LiveRequest, { onBar, onDisconnect, onReconnect }: LiveHandlers): () => void {
    this.symbols.push(symbol);
    const listener: Listener = { handlers: { onBar, onDisconnect, onReconnect }, losing: 0, heardFrom: Infinity };
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** A bar replaces the one with the same time, also an earlier one. */
  tick(bar: Bar): void {
    let index = this.past.length;
    while (index > 0 && this.past[index - 1]!.time >= bar.time) {
      index--;
    }
    this.past.splice(index, this.past[index]?.time === bar.time ? 1 : 0, bar);
    for (const listener of [...this.listeners]) {
      if (listener.losing) {
        continue;
      }
      listener.heardFrom = Math.min(listener.heardFrom, bar.time);
      listener.handlers.onBar(bar);
    }
  }

  lose(listener: Listener, ticks: number): void {
    listener.losing = ticks;
    listener.handlers.onDisconnect();
  }

  /** One tick less until it is back. */
  recover(listener: Listener): void {
    listener.losing--;
    if (!listener.losing) {
      listener.handlers.onReconnect();
    }
  }
}
