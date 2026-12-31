import type { Bar, Datafeed, LiveHandlers } from '@candlespan/core';

/** Milliseconds. Well below the 60 seconds that the chart waits for an answer. */
const LONGEST_HOLD = 20_000;

/** When the candle of this minute after 10:00 opens. */
export const at = (minute: number) => Date.UTC(2026, 0, 1, 10, minute);
export const clock = (time: number) => new Date(time).toISOString().slice(11, 16);

const candle = (minute: number, open: number, close: number): Bar => ({
  time: at(minute),
  open,
  high: Math.max(open, close) + 0.6,
  low: Math.min(open, close) - 0.6,
  close,
});

// The hour before 10:00. Always the same, and it ends at 100.
const closeOf = (minute: number) => Math.round(1000 - 40 * Math.sin(minute / 9) - 18 * Math.sin(minute / 2.3)) / 10;
const HOUR_BEFORE = Array.from({ length: 60 }, (_, i) => candle(i - 60, closeOf(i - 60), closeOf(i - 59)));

/** The last answer to "give me the newest bars". */
export interface Answer {
  readonly state: 'on its way' | 'arrived' | 'failed';
  readonly bars: readonly Bar[];
}

/** A server with history and live bars, and the connection to it. All of it is in this page, so nothing depends on a network. */
export class MadeUpServer {
  /** What the market has done. It goes on without us. */
  bars: readonly Bar[] = [...HOUR_BEFORE, candle(0, 100, 102)];
  isConnected = true;
  answer: Answer | null = null;
  /** Lets go of the answer that is held back, if there is one. */
  release: (() => void) | null = null;

  private live: LiveHandlers | null = null;
  private holds = false;
  private readonly failures: number;
  private failuresLeft = 0;
  private readonly tell: (what?: string) => void;

  /** `failures`: so many requests for history fail after a reconnect. `tell` hears of everything that happens. */
  constructor(failures: number, tell: (what?: string) => void) {
    this.failures = failures;
    this.tell = tell;
  }

  readonly datafeed: Datafeed = {
    resolveSymbol: async () => ({ id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1m'] }),

    getBars: async ({ before, limit }, signal) => {
      if (before !== undefined) {
        return this.bars.filter(({ time }) => time < before).slice(-limit);
      }
      const bars = this.bars.slice(-limit); // what the server knows now, for an answer that can arrive later
      this.tell(`The chart asks for the newest ${limit} bars.`);
      if (this.failuresLeft > 0) {
        this.failuresLeft--;
        this.answer = { state: 'failed', bars: [] };
        this.tell('That request fails.');
        throw new Error('No prices at the moment');
      }
      if (this.holds) {
        this.answer = { state: 'on its way', bars };
        await this.hold(signal);
      }
      this.answer = { state: 'arrived', bars };
      this.tell(`The answer arrives. ${closesOf(bars)}`);
      return bars;
    },

    subscribeBars: (_request, handlers) => {
      this.live = handlers;
      this.send(); // the open bar at once
      return () => {
        this.live = null;
        this.tell('The chart ends its subscription.');
      };
    },
  };

  disconnect() {
    this.isConnected = false;
    this.tell('The connection is lost.');
    this.live?.onDisconnect();
  }

  /** 10:00 closes at another price than the chart has seen, and three more candles open. */
  advance() {
    this.bars = [...HOUR_BEFORE, candle(0, 100, 103), candle(1, 103, 101), candle(2, 101, 104), candle(3, 104, 104)];
    this.tell('Two minutes pass. Nothing of it reaches the chart.');
    this.send();
  }

  reconnect() {
    this.isConnected = this.holds = true;
    this.failuresLeft = this.failures;
    this.tell('The connection is back.');
    this.live?.onReconnect(); // The chart asks for history in here. The new price comes after it, so the answer has an older one.
    this.bars = [...this.bars.slice(0, -1), candle(3, 104, 105)];
    this.send();
  }

  private send() {
    if (!this.isConnected || !this.live) {
      return;
    }
    const bar = this.bars.at(-1)!;
    this.tell(`A live bar comes. ${closesOf([bar])}`);
    this.live.onBar(bar);
  }

  /** Until `release`, or until the time is over. The signal is aborted when the chart does not want the answer any more. */
  private hold(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const end = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', giveUp);
        this.release = null;
      };
      const giveUp = () => {
        end();
        reject(signal.reason);
      };
      const timer = setTimeout(() => this.release?.(), LONGEST_HOLD);
      signal.addEventListener('abort', giveUp);
      this.release = () => {
        end();
        this.holds = false;
        resolve();
      };
      this.tell();
    });
  }
}

/** Those from 10:00 on. */
const closesOf = (bars: readonly Bar[]) =>
  bars
    .filter(({ time }) => time >= at(0))
    .map(({ time, close }) => `${clock(time)}: ${close}`)
    .join(', ');
