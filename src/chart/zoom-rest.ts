import type { Clock } from '../clock.ts';

/** So long a zoom has to rest, in milliseconds. */
const REST = 300;

/**
 * The bar width that the state has. It follows the zoom when that has rested: a page that stores it is not called for
 * every frame.
 */
export class ZoomRest {
  private told: number;
  private last: number;
  private cancel: (() => void) | undefined;

  constructor(
    private readonly clock: Pick<Clock, 'after'>,
    private readonly width: () => number,
    private readonly rested: () => void,
  ) {
    this.told = this.last = width();
  }

  get barWidth(): number {
    return this.told;
  }

  /** After whatever may have moved the view. */
  look(): void {
    const width = this.width();
    if (width === this.last) {
      return;
    }
    this.last = width;
    this.cancel?.();
    this.cancel =
      width === this.told
        ? undefined
        : this.clock.after(REST, () => {
            this.settle();
            this.rested();
          });
  }

  /** `barWidth` is the newest one at once, no timer runs any more, and nobody is told. */
  settle(): void {
    this.cancel?.();
    this.cancel = undefined;
    this.told = this.last = this.width();
  }
}
