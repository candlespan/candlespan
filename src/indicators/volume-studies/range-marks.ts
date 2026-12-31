import type { Frame, Hit, Layer, Painter, PointerAt } from '../../module-types.ts';
import type { ActiveItem } from '../active-list.ts';
import { paintHandle } from './handle.ts';
import type { Range } from './ranges.ts';
import type { Around } from './row.ts';

/** From the highest price of the range to the line above it, and from there to the edge of the pane at least. In CSS pixels. */
const [ABOVE, EDGE] = [10, 12];
const OPACITY = 0.6;

export interface MarkedRange {
  readonly item: ActiveItem;
  readonly frame: Frame;
  readonly range: Range;
  /** The highest price in it. */
  readonly high: number;
}

/** The line above a range that a trader has picked: it says from where to where, and is what can be taken hold of. */
export class RangeMarks implements Layer {
  private readonly around: Around;
  private readonly now: () => MarkedRange | null;

  constructor(around: Around, now: () => MarkedRange | null) {
    this.around = around;
    this.now = now;
  }

  draw(painter: Painter, frame: Frame): void {
    const at = this.place();
    if (!at) {
      return;
    }
    const { left, right, y, item } = at;
    const { color } = item.inputs as { color: string };
    const isSelected = this.around.isSelected(item.key);
    painter.rect(left, y - 0.5, Math.max(1, right - left), isSelected ? 2 : 1, color, isSelected ? 1 : OPACITY);
    if (isSelected) {
      for (const x of [left, right]) {
        paintHandle(painter, x, y, color, frame.theme.background);
      }
    } else {
      for (const x of [left, right]) {
        painter.rect(x - 0.5, y, 1, 6, color, OPACITY);
      }
    }
  }

  hit({ x, y, reach }: PointerAt): readonly Hit[] {
    const at = this.place();
    const grip = at && this.around.gripOf(at.item);
    if (!at || !grip) {
      return [];
    }
    const { left, right, item, range } = at;
    if (this.around.isSelected(item.key)) {
      const [from, to] = [left, right].map((end) => Math.hypot(x - end, y - at.y)) as [number, number];
      // Of two at one place, such as those of a single bar, the last one: it can go on to the right.
      const [distance, end] = to <= from ? [to, 'to' as const] : [from, 'from' as const];
      if (distance <= reach) {
        return [{ ...grip, distance, cursor: 'ew-resize', drag: (at) => this.around.hold(item, range, end, at) }];
      }
    }
    const distance = Math.hypot(Math.max(left - x, 0, x - right), y - at.y);
    if (distance > reach) {
      return [];
    }
    return [
      {
        ...grip,
        distance,
        ...(this.around.isSelected(item.key) && {
          cursor: 'grab',
          drag: (at: PointerAt) => this.around.hold(item, range, 'both', at),
        }),
      },
    ];
  }

  private place(): (MarkedRange & { readonly left: number; readonly right: number; readonly y: number }) | null {
    const now = this.now();
    if (!now) {
      return null;
    }
    const { frame, range, high } = now;
    const y = frame.y(high) - ABOVE;
    return {
      ...now,
      left: frame.x(range.from),
      right: frame.x(range.to),
      // Also where its prices are out of sight.
      y: Math.max(frame.legendHeight + EDGE, Math.min(frame.height - EDGE, Number.isNaN(y) ? EDGE : y)),
    };
  }
}
