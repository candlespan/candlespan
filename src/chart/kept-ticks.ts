import type { TimeTick } from '../scale/time-labels.ts';

/**
 * The time labels of the last frames, also of one more view on each side. Which bars have one does not depend on where the
 * view stands, so a chart that is moved needs new ones only at the end of these.
 */
export class KeptTicks {
  private reason: readonly unknown[] = [];
  private from = Infinity;
  private to = -1;
  private ticks: readonly TimeTick[] = [];

  /** `length`: so many places there are. `make` is asked again once something in `reason` is another one. */
  between(
    from: number,
    to: number,
    length: number,
    make: (from: number, to: number) => TimeTick[],
    ...reason: readonly unknown[]
  ): TimeTick[] {
    if (
      from < this.from ||
      to > this.to ||
      reason.length !== this.reason.length ||
      reason.some((value, i) => value !== this.reason[i])
    ) {
      const view = to - from + 1;
      this.from = Math.max(0, from - view);
      this.to = Math.min(length - 1, to + view);
      this.ticks = make(this.from, this.to);
      this.reason = reason;
    }
    return this.ticks.filter(({ index }) => index >= from && index <= to);
  }
}
