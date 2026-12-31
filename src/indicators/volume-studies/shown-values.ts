import type { Clock } from '../../clock.ts';
import type { StudyValues } from './types.ts';

/** What each study shows, for the page. */
export class ShownValues {
  private readonly values = new Map<string, StudyValues | null>();
  private readonly watchers = new Set<{
    readonly key: string;
    readonly listener: (values: StudyValues | null) => void;
    told?: StudyValues | null;
  }>();
  private stop: (() => void) | null = null;
  private readonly clock: Clock;
  private readonly report: (cause: unknown) => void;

  constructor(clock: Clock, report: (cause: unknown) => void) {
    this.clock = clock;
    this.report = report;
  }

  of(key: string): StudyValues | null {
    return this.values.get(key) ?? null;
  }

  /** Watchers hear of it later: this can be inside of a frame, and they are code of the page. */
  set(key: string, values: StudyValues | null): void {
    if (values) {
      this.values.set(key, values);
    } else {
      this.values.delete(key);
    }
    if (this.watchers.size) {
      this.stop ??= this.clock.after(0, () => this.tell());
    }
  }

  watch(key: string, listener: (values: StudyValues | null) => void): () => void {
    const watcher = { key, listener };
    this.watchers.add(watcher);
    this.call(watcher);
    return () => void this.watchers.delete(watcher);
  }

  end(): void {
    this.stop?.();
    this.watchers.clear();
  }

  private tell(): void {
    this.stop = null;
    for (const watcher of [...this.watchers]) {
      if (this.watchers.has(watcher) && this.of(watcher.key) !== watcher.told) {
        this.call(watcher);
      }
    }
  }

  private call(watcher: {
    readonly key: string;
    readonly listener: (values: StudyValues | null) => void;
    told?: StudyValues | null;
  }): void {
    watcher.told = this.of(watcher.key);
    try {
      watcher.listener(watcher.told);
    } catch (cause) {
      this.report(cause);
    }
  }
}
