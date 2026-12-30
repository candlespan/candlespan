import type { Frame, Hold, PointerAt } from './module-types.ts';

/** While a module has the input. The table in docs/modules.md says what ends it. */
export interface TakenInput {
  end(): void;
  /**
   * Where the crosshair stands meanwhile, for example where a finger beside it has moved it to. Null: at the pointer. Older
   * bars do not move it to another one.
   */
  cross(at: { readonly index: number; readonly value: number } | null): void;
}

/**
 * What a pointer does in the main pane while a module has the input. `pointInput` of `@candlespan/core/point-input` makes them out
 * of a few functions. Write your own ones only if you need others.
 */
export type InputRules = (chart: InputChart) => InputGesture;

/** CSS pixels from the top left of the chart, and the keys that are held. */
export interface InputPoint {
  readonly x: number;
  readonly y: number;
  readonly keys?: Pick<PointerAt, 'shift' | 'ctrl' | 'alt'>;
}

export interface InputChart {
  /** What the pointer moves on, and has the focus of the chart. */
  readonly root: HTMLElement;
  /** What modules have put around it and can open something from. */
  beside(): readonly HTMLElement[];
  /** What the main pane shows. Null without a picture. */
  frame(): Frame | null;
  /** By the scales of the main pane, also beside its plot. Null without a picture. */
  at(point: InputPoint, touch: boolean): (PointerAt & { readonly edge: boolean }) | null;
  /** The price scale stands still until `hold(false)`, and nothing moves the chart. */
  hold(on: boolean): void;
  repaint(): void;
  /** Ends what is pressed or held, or else the input. */
  escape(): void;
  /** What it throws, also later, is a failure of the module and ends the input. */
  run(call: () => void): void;
  /** What `drag` returns, but it hears of exactly one end, also when the module fails or leaves. */
  guard(drag: () => Hold): Hold;
}

/** A pointer from its press until it is up. The chart does with it what `drag` and `release` have not taken. */
export interface InputGesture {
  /** Something is pressed: the page must not scroll. */
  grabs(): boolean;
  /** No other finger joins. */
  takes(): boolean;
  cursorAt(point: InputPoint): string | undefined;
  /** A mouse that presses nothing, also after a drag of the chart. Null: it has left. */
  over(point: InputPoint | null): void;
  press(point: InputPoint, touch: boolean): void;
  /** The press has moved 5 px, and asked again with every move. False: the chart moves. */
  drag(): boolean;
  move(point: InputPoint): void;
  /** False: it was not for the input. */
  release(point: InputPoint): boolean;
  /** Of what is pressed or held, and not of the input. Whether there was something. */
  cancel(reason: string): boolean;
  /** The input is over, called once. `told`: false after `end()`. */
  end(reason: string, told: boolean): void;
  /**
   * The chart takes every Escape before the page and ends something with it. True: this one is on its way to somebody who
   * needs it first, an open menu for example. Call `escape` if it comes back.
   */
  leaves(event: KeyboardEvent): boolean;
  cross(at: { readonly index: number; readonly value: number } | null): void;
  /** Where the crosshair stands in this picture of the main pane, null if outside of it. Undefined: where the pointer is. */
  crossOn(frame: Frame): { readonly x: number; readonly y: number } | null | undefined;
}
