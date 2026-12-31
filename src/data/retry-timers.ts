/** Runs a failed request again after 1, 2, 4, 8, 16, then every 30 seconds, counted per kind. */
export class RetryTimers<Kind extends string> {
  private readonly timers = new Map<Kind, ReturnType<typeof setTimeout>>();
  private readonly failures = new Map<Kind, number>();

  /** At most one retry per kind is pending: a new one takes the place of the last. */
  schedule(kind: Kind, run: () => void): void {
    clearTimeout(this.timers.get(kind));
    const failures = this.failures.get(kind) ?? 0;
    this.failures.set(kind, failures + 1);
    this.timers.set(kind, setTimeout(run, Math.min(1000 * 2 ** failures, 30_000)));
  }

  /** Whether this kind has failed since its last reset. */
  failed(kind: Kind): boolean {
    return this.failures.has(kind);
  }

  /** After a success, or when the request is not needed any more. */
  reset(kind: Kind): void {
    clearTimeout(this.timers.get(kind));
    this.failures.delete(kind);
  }

  clear(): void {
    for (const id of this.timers.values()) {
      clearTimeout(id);
    }
    this.failures.clear();
  }
}
