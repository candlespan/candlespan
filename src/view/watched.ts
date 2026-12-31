import { because } from '../tell-page.ts';

/** Gets what is there now, and what it was told before: null at first. */
export type Listener<T> = (now: T | null, before: T | null) => void;

/** What the last frame has drawn, for a page that reads it at any time and hears of each change. Nobody hears an old value after a new one. */
export class Watched<T extends object> {
  now: T | null = null;
  private readonly listeners = new Map<Listener<T>, T | null>(); // and what each was told last
  private hasEnded = false;
  private readonly isSame: (one: T, other: T) => boolean;
  private readonly report: (error: unknown) => void;

  constructor(isSame: (one: T, other: T) => boolean, report: (error: unknown) => void) {
    this.isSame = isSame;
    this.report = report;
  }

  /** Nobody hears of it yet: a listener reads the other values of the same frame too. */
  put(next: T | null): void {
    if (next === null || this.now === null || !this.isSame(next, this.now)) {
      this.now = next;
    }
  }

  tell(): void {
    const { now } = this;
    for (const [listener, told] of [...this.listeners]) {
      // A listener has changed the chart, and all have heard of that already.
      if (this.now !== now) {
        return;
      }
      if (told !== now && this.listeners.has(listener)) {
        this.call(listener, told);
      }
    }
  }

  /** Tells it what is there before this returns. */
  watch(listener: Listener<T>): () => void {
    if (this.hasEnded) {
      return () => {};
    }
    if (typeof listener !== 'function') {
      throw new TypeError('view: "watch" needs a function');
    }
    // The same function twice is two listeners.
    const own: Listener<T> = (now, before) => listener(now, before);
    this.call(own, null);
    return () => void this.listeners.delete(own);
  }

  /** `now` can still be read. */
  end(): void {
    this.hasEnded = true;
    this.listeners.clear();
  }

  private call(listener: Listener<T>, before: T | null): void {
    this.listeners.set(listener, this.now);
    try {
      listener(this.now, before);
    } catch (cause) {
      this.report(because('view: a listener threw', cause));
    }
  }
}
