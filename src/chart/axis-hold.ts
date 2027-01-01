/**
 * The height of the legend changes the range of the prices, that the width of the axis, that the bars in view, and these
 * what the legend says. This could go round without end. So once two frames in a row were only for a legend of another
 * height, the axis gets no narrower until something else than the last price is new.
 */
export class AxisHold {
  private reason: readonly unknown[] = [];
  private before: number | null = null; // the width in a frame that asked for this one
  private widest = 0;

  /** In CSS pixels. */
  atLeast(...reason: readonly unknown[]): number {
    if (reason.some((value, i) => value !== this.reason[i])) {
      this.widest = 0;
      this.before = null;
    }
    this.reason = reason;
    return this.widest;
  }

  /** `again`: the legend has another height than the frame was made for, so there will be one more. */
  drawn(width: number, again: boolean): void {
    if (again && this.before !== null) {
      this.widest = Math.max(this.widest, this.before, width);
    }
    this.before = again ? width : null;
  }
}
