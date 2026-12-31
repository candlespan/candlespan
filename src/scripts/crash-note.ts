import { because } from '../tell-page.ts';
import type { InTheBrowser } from './types.ts';

type Place = InTheBrowser['crashNote'];

/** Remembers over a crash of the page which scripts were on their first run. The place holds their `versionId`s as a JSON list. */
export class CrashNote {
  /** The runs that stand in the note. */
  private readonly running = new Set<{ readonly versionId: string }>();
  /** By `versionId`, over how many bars it has run, for the first time or with twice the bars of the time before. */
  private readonly ended = new Map<string, number>();
  /** What the page before has left. */
  private readonly before = new Set<string>();
  private isRead = false;
  private written: string | null = null;
  private place: Place;
  private readonly report: (error: unknown) => void;

  constructor(place: Place, report: (error: unknown) => void) {
    this.place = place;
    this.report = report;
  }

  /** Often it is another object for the same store. What runs now stands in it at once. */
  setPlace(place: Place): void {
    this.place = place;
    this.isRead = false;
    this.write();
  }

  /** It was on its first run when the page before ended, and nobody has pressed since. */
  has(versionId: string): boolean {
    this.read();
    return this.before.has(versionId);
  }

  /**
   * Before a run. The function that comes back is for its end, however it ends. `ran` is false when the program may not have run
   * over all of these bars: then the next run is still the first one.
   */
  begins(versionId: string, bars: number): (ran: boolean) => void {
    const ended = this.ended.get(versionId) ?? 0;
    if (bars < 2 * ended) {
      return () => {};
    }
    const run = { versionId };
    this.running.add(run);
    this.write();
    return (ran) => {
      if (ran) {
        this.ended.set(versionId, Math.max(bars, this.ended.get(versionId) ?? 0));
      }
      this.running.delete(run);
      this.write();
    };
  }

  /** The trader has pressed. */
  forget(versionId: string): void {
    this.read();
    this.before.delete(versionId);
    this.write();
  }

  /** The page is closed or reloaded: what runs now has not ended it. */
  leave(): void {
    this.running.clear();
    this.write();
  }

  private read(): void {
    if (this.isRead) {
      return;
    }
    this.use((place) => {
      const note = place.read();
      const left: unknown = JSON.parse(note ?? '[]');
      if (!Array.isArray(left) || !left.every((each) => typeof each === 'string')) {
        throw new TypeError('it is no list of versions');
      }
      // What this page has written there itself has ended no page.
      if (note !== this.written) {
        for (const versionId of left) {
          this.before.add(versionId);
        }
      }
      this.written = note;
      this.isRead = true;
    });
  }

  private write(): void {
    this.read();
    const versions = new Set([...this.before, ...[...this.running].map(({ versionId }) => versionId)]);
    const note = versions.size ? JSON.stringify([...versions]) : null;
    if (note === this.written) {
      return;
    }
    this.use((place) => {
      place.write(note);
      this.written = note;
    });
  }

  /** The place is code of the page. One that throws is not used again. */
  private use(work: (place: NonNullable<Place>) => void): void {
    if (!this.place) {
      return;
    }
    try {
      work(this.place);
    } catch (cause) {
      this.place = undefined;
      this.report(because('"crashNote" failed', cause));
    }
  }
}
