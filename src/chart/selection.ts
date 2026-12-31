/** One thing is selected per chart, whatever module it belongs to. */
export class Selection {
  private lost: (() => void) | null = null;

  /** The new one has it at once, then the one before hears of it. Returns what gives it back, and nobody hears of that. */
  take(lost: () => void): () => void {
    const before = this.lost;
    // One of its own for each call: the same function can come twice, and an old one must not give back a new selection.
    const own = () => lost();
    this.lost = own;
    before?.();
    return () => {
      if (this.lost === own) {
        this.lost = null;
      }
    };
  }

  /** Whether something was selected. */
  lose(): boolean {
    const { lost } = this;
    this.lost = null;
    lost?.();
    return lost !== null;
  }
}
