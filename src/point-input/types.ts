import type { Frame, Hold, PointerAt } from '../module-types.ts';

/** What a module does with the pointer while it has taken the input. `frame` is the one that `at` was read from. */
export interface PointInput {
  /** Over the plot. Default: 'crosshair'. */
  readonly cursor?: string | undefined;
  /** A mouse without a pressed button. Null: it has left the plot. */
  move?(at: PointerAt | null, frame: Frame): void;
  /** A click with the first button, or a finger that goes up without having moved 5 px, however long it was down. */
  press(at: PointerAt, frame: Frame): void;
  /**
   * From the point of the press on, also for a finger that slides. What it returns gets the rest. Missing or null: the drag
   * moves the chart.
   */
  drag?(at: PointerAt, frame: Frame): Hold | null;
  /** Escape, another symbol, another input, `input: false`, the module leaves. Not called for `end()`. */
  cancel(reason: string): void;
}
