import type { Frame, Painter } from '../../module-types.ts';
import { middleOf } from './profile.ts';
import type { Profile, ProfileRow } from './types.ts';

const MOST_WIDTH = 160;
/** With less room only the line at the point is there. */
const LEAST_ROOM = 12;
const DASH = 4;
/** A line between two rows, once they are high enough for it. */
const GAP_FROM = 5;

const [OUTSIDE, INSIDE, LINE, POINT] = [0.22, 0.42, 0.75, 1];

export interface ProfileLook {
  readonly color: string;
  readonly side: 'left' | 'right';
  readonly width: number;
  readonly lines: boolean;
}

/** Between `left` and `right` of the pane, in CSS pixels. */
export function paintProfile(
  painter: Painter,
  frame: Frame,
  profile: Profile,
  { left, right }: { left: number; right: number },
  look: ProfileLook,
  tickSize: number,
): void {
  const { height, y } = frame;
  const { rows, point, area } = profile;
  const room = right - left;
  const most = Math.max(...rows.map(({ volume }) => volume));
  if (!(room > 0) || !most) {
    return;
  }
  if (room >= LEAST_ROOM) {
    const longest = Math.min(MOST_WIDTH, (room * look.width) / 100);
    const isIn = ({ low, high }: ProfileRow) => area !== null && low >= area.low && high <= area.high;
    // Of several rows on one pixel only the longest is there: a sum of them would look like one price.
    const thin = new Map<number, ProfileRow>();
    const paint = (row: ProfileRow, top: number, size: number) => {
      const width = (row.volume / most) * longest;
      painter.rect(
        look.side === 'left' ? left : right - width,
        top,
        width,
        size,
        look.color,
        isIn(row) ? INSIDE : OUTSIDE,
      );
    };
    for (const row of rows) {
      const top = y(row.high + tickSize / 2);
      // On a logarithm half a tick below the lowest price can have no place.
      const lower = y(row.low - tickSize / 2);
      const bottom = Number.isNaN(lower) ? height + 1 : lower;
      if (!row.volume || Number.isNaN(top) || bottom < 0 || top > height) {
        continue;
      }
      if (bottom - top >= 1) {
        paint(row, top, bottom - top - (bottom - top >= GAP_FROM ? 1 : 0));
      } else if (row.volume > (thin.get(Math.round(top))?.volume ?? 0)) {
        thin.set(Math.round(top), row);
      }
    }
    for (const [top, row] of thin) {
      paint(row, top, 1);
    }
  }
  if (!look.lines || !point || !area) {
    return;
  }
  const middle = y(middleOf(point, tickSize));
  if (room >= LEAST_ROOM) {
    for (const edge of [area.high, area.low]) {
      const at = y(edge);
      if (Number.isNaN(at) || Math.round(at) === Math.round(middle)) {
        continue;
      }
      for (let x = left; x < right; x += 2 * DASH) {
        painter.rect(x, at, Math.min(DASH, right - x), 1, look.color, LINE);
      }
    }
  }
  if (!Number.isNaN(middle)) {
    painter.rect(left, middle - 1, room, 2, look.color, POINT);
  }
}
