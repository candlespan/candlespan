import { isCalendarInterval } from '../interval.ts';
import { fromZoned } from '../scale/time-zone.ts';
import { endOf, isOpen } from '../time/periods.ts';
import type { Bar, Interval } from '../types.ts';

const LONGEST = 2 ** 31 - 1; // that a timer can wait, 25 days

/** Tells when the last bar of the chart ends, which can be without any new price. */
export class PeriodEnd {
  private readonly ended: () => void;
  private isOver: (() => boolean) | null = null; // null: nothing is open
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(ended: () => void) {
    this.ended = ended;
  }

  /** `timezone` is that of the exchange. */
  look(bar: Bar | undefined, interval: Interval, timezone: string): void {
    this.stop();
    if (!bar) {
      return;
    }
    const end = endOf(bar.time, interval);
    const moment = isCalendarInterval(interval) ? fromZoned(end, timezone) : end;
    const isOver = () => !isOpen(bar, interval, timezone, Date.now());
    if (isOver()) {
      return;
    }
    this.isOver = isOver;
    const wait = () => {
      const left = moment - Date.now();
      // Where the clock is changed at midnight a day can go on for a while after that.
      this.timer = setTimeout(() => void (this.check() || wait()), left > 0 ? Math.min(left, LONGEST) : 1000);
    };
    wait();
  }

  /** Before a frame too: the timer of a page in the background can be late. Returns whether the bar has ended. */
  check(): boolean {
    if (!this.isOver?.()) {
      return false;
    }
    this.stop();
    this.ended();
    return true;
  }

  stop(): void {
    clearTimeout(this.timer);
    this.isOver = null;
  }
}
