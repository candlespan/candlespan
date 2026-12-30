import type { HitEnd } from './hit-gesture.ts';
import type { Point } from './hits.ts';

/** Who has a pointer from its press until it is up. The chart does with it what `drag` and `release` have not taken. */
export interface Gesture {
  grabs(): boolean; // the page must not scroll
  takes(): boolean; // no other finger joins
  /** Of a mouse that presses nothing. */
  cursorAt(point: Point): string | undefined;
  /** A mouse that presses nothing is here, also right after it went up. Null: it has left. */
  over?(point: Point | null): void;
  press(point: Point, touch: boolean): void;
  drag(): boolean;
  move(point: Point): void;
  release(point: Point, rested?: boolean): boolean;
  /** Of a press or of what is held. */
  cancel(reason: HitEnd): unknown;
}
