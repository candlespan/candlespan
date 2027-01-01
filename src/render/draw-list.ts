import { LineBuffer } from './line-buffer.ts';
import { RectBuffer } from './rect-buffer.ts';
import { StripBuffer } from './strip-buffer.ts';

export interface Clip {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Neighbours in drawing order that can be painted together: `count` instances of a buffer from `first` on.
 * Segments in one batch have one color and are blended as one line, however they overlap.
 */
export interface Batch {
  readonly shape: 'rect' | 'line' | 'strip';
  readonly clip: Clip;
  readonly first: number;
  readonly count: number;
}

const NO_CLIP: Clip = { left: 0, top: 0, right: Infinity, bottom: Infinity };
/** Wider than any canvas, and still exact in the shader. */
const MAX_LINE_WIDTH = 16_384;
/** Beyond this many pixels a float64 no longer tells where on the screen a line passes. */
const MAX_DISTANCE = 1e15;

/** The number at a share of the way from `a` to `b`. At 1 it is `b` itself, which a float error could miss. */
const between = (a: number, b: number, share: number) => (share === 1 ? b : a + (b - a) * share);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** The share of the way from `a` to `b` at which 0 is passed, or 1 if that is not after `share`. */
const nextZero = (a: number, b: number, share: number) => (a * b < 0 && a / (a - b) > share ? a / (a - b) : 1);

/**
 * Shapes in the order in which they are drawn. Lengths are device pixels from the top left, colors 0xAABBGGRR.
 * Only what can be seen gets into the list, so whatever a module passes, the shaders get small, finite numbers.
 */
export class DrawList {
  readonly buffers = { rect: new RectBuffer(), line: new LineBuffer(), strip: new StripBuffer() };
  #batches: { shape: Batch['shape']; clip: Clip; color?: number; first: number; count: number }[] = [];
  #clip = NO_CLIP;

  get batches(): readonly Batch[] {
    return this.#batches;
  }

  clear(): void {
    this.buffers.rect.clear();
    this.buffers.line.clear();
    this.buffers.strip.clear();
    this.#batches = [];
    this.#clip = NO_CLIP;
  }

  /** Holds until the next call or `clear`. */
  clip(x: number, y: number, width: number, height: number): void {
    const { left, top, right, bottom } = this.#clip;
    if (x === left && y === top && x + width === right && y + height === bottom) {
      return;
    }
    this.#clip = { left: x, top: y, right: x + width, bottom: y + height };
  }

  rect(x: number, y: number, width: number, height: number, rgba: number): void {
    if (!Number.isFinite(x + y + width + height)) {
      return;
    }
    const { left, top, right, bottom } = this.#clip;
    const x0 = Math.max(left, x);
    const y0 = Math.max(top, y);
    const w = Math.min(right, x + width) - x0;
    const h = Math.min(bottom, y + height) - y0;
    if (w <= 0 || h <= 0) {
      return;
    }
    this.#extend('rect');
    this.buffers.rect.push(x0, y0, w, h, rgba);
  }

  /** A line with round ends. */
  segment(x0: number, y0: number, x1: number, y1: number, width: number, rgba: number): void {
    // Written so that NaN fails too.
    if (!(width > 0 && Math.abs(x0) + Math.abs(y0) + Math.abs(x1) + Math.abs(y1) < MAX_DISTANCE)) {
      return;
    }
    const thickness = Math.min(width, MAX_LINE_WIDTH);
    // The ends are cut here and not only on the GPU, because float32 would move a line that ends far outside.
    // One pixel more than half the width keeps the new round ends out of sight.
    const reach = thickness / 2 + 1;
    const { left, top, right, bottom } = this.#clip;
    const dx = x1 - x0;
    const dy = y1 - y0;
    // Where, from 0 to 1, the line crosses the edges. Without a slope that is Infinity on the proper side.
    const xLeft = (left - reach - x0) / dx;
    const xRight = (right + reach - x0) / dx;
    const yTop = (top - reach - y0) / dy;
    const yBottom = (bottom + reach - y0) / dy;
    const from = Math.max(0, Math.min(xLeft, xRight), Math.min(yTop, yBottom));
    const to = Math.min(1, Math.max(xLeft, xRight), Math.max(yTop, yBottom));
    // NaN for a line exactly on such an edge, which cannot be seen either.
    if (!(from <= to)) {
      return;
    }
    this.#extend('line', rgba);
    this.buffers.line.push(x0 + dx * from, y0 + dy * from, x0 + dx * to, y0 + dy * to, thickness, rgba);
  }

  /**
   * The area between two edges, from (x0, one0) to (x1, one1) and from (x0, other0) to (x1, other1). How much of the color
   * stays at the height y is `y * slope + start`, cut to 0 to 1.
   */
  strip(
    x0: number,
    one0: number,
    other0: number,
    x1: number,
    one1: number,
    other1: number,
    rgba: number,
    slope = 0,
    start = 1,
  ): void {
    const distance =
      Math.abs(x0) + Math.abs(one0) + Math.abs(other0) + Math.abs(x1) + Math.abs(one1) + Math.abs(other1);
    // Written so that NaN fails too.
    if (!(distance < MAX_DISTANCE) || x0 === x1) {
      return;
    }
    const { left, top, right, bottom } = this.#clip;
    const xLeft = (left - x0) / (x1 - x0);
    const xRight = (right - x0) / (x1 - x0);
    const end = Math.min(1, Math.max(xLeft, xRight));
    let share = Math.max(0, Math.min(xLeft, xRight));
    let x = between(x0, x1, share);
    let one = clamp(between(one0, one1, share), top, bottom);
    let other = clamp(between(other0, other1, share), top, bottom);
    // One piece up to each place where an edge passes the top or the bottom of the clip or the edges meet. Neighbours get
    // the same numbers there, also those of two strips, so the graphics card gives each pixel to exactly one of them.
    while (share < end) {
      share = Math.min(
        end,
        nextZero(one0 - top, one1 - top, share),
        nextZero(one0 - bottom, one1 - bottom, share),
        nextZero(other0 - top, other1 - top, share),
        nextZero(other0 - bottom, other1 - bottom, share),
        nextZero(one0 - other0, one1 - other1, share),
      );
      const nextX = between(x0, x1, share);
      const nextOne = clamp(between(one0, one1, share), top, bottom);
      const nextOther = clamp(between(other0, other1, share), top, bottom);
      if (one !== other || nextOne !== nextOther) {
        this.#extend('strip');
        this.buffers.strip.push(x, one, other, nextX, nextOne, nextOther, rgba, slope, start);
      }
      x = nextX;
      one = nextOne;
      other = nextOther;
    }
  }

  #extend(shape: Batch['shape'], color?: number): void {
    const last = this.#batches.at(-1);
    if (last?.shape === shape && last.clip === this.#clip && last.color === color) {
      last.count++;
    } else {
      this.#batches.push({ shape, clip: this.#clip, color, first: this.buffers[shape].count, count: 1 });
    }
  }
}
