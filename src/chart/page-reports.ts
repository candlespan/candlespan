/** Who has asked for a report: once it has left, nobody waits for that. */
type Asker = { readonly left: boolean };

const PAGE: Asker = { left: false };

/** Lets the pages of all charts wait until several charts have their change. One for all charts of a page. */
export class PageReports {
  /** A page hears of a change right now. */
  isTelling = false;
  private depth = 0;
  private readonly waiting = new Map<object, Map<Asker, () => void>>();

  /** `report` for this `key`, at once or when nothing is held any more. Of several that wait the newest counts whose `asker` is still there, at the place of the first. */
  tell(key: object, report: () => void, asker = PAGE): void {
    if (!this.depth) {
      return this.now(report);
    }
    const asked = this.waiting.get(key) ?? new Map<Asker, () => void>();
    asked.delete(asker); // or it would keep its old place
    this.waiting.set(key, asked.set(asker, report));
  }

  hold(run: () => void): void {
    this.depth++;
    try {
      run();
    } finally {
      this.depth--;
      // Also if it threw: what it has changed before that has changed.
      this.tellAll();
    }
  }

  private tellAll(): void {
    // Each one can change a chart, and what waits then is told in there.
    while (!this.depth && this.waiting.size) {
      const [key, asked] = this.waiting.entries().next().value!;
      this.waiting.delete(key);
      const [, report] = [...asked].reverse().find(([{ left }]) => !left) ?? [];
      try {
        if (report) {
          this.now(report);
        }
      } catch (error) {
        console.error('candlespan: a listener of the page threw', error);
      }
    }
  }

  private now(report: () => void): void {
    const before = this.isTelling;
    this.isTelling = true;
    try {
      report();
    } finally {
      this.isTelling = before;
    }
  }
}
