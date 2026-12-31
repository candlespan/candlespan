import type { EventIndex, Placed } from './groups.ts';
import { AHEAD } from './range.ts';
import { isUpcoming } from './words.ts';

export type Section = 'view' | 'waiting' | 'upcoming' | 'pending';

export interface Entry {
  readonly placed: Placed;
  readonly section: Section;
}

/** How many stand in the list at once. */
export const PAGE = 50;

const ORDER: readonly Section[] = ['view', 'waiting', 'upcoming', 'pending'];

function sectionOf(placed: Placed, { from, to }: Bars, now: number): Section | null {
  const { place, time } = placed;
  if (place === null) {
    return 'pending';
  }
  if (typeof place === 'object') {
    return place.index >= from && place.index <= to ? 'view' : null;
  }
  if (place === 'older') {
    return null;
  }
  if (!isUpcoming(placed, now)) {
    return 'waiting';
  }
  return time <= now + AHEAD ? 'upcoming' : null;
}

/** The indexes of the first and the last bar that can be seen. */
interface Bars {
  readonly from: number;
  readonly to: number;
}

/** What belongs to these bars, and what has no bar yet. */
export const entriesOf = ({ all }: EventIndex, bars: Bars, now: number): readonly Entry[] => {
  const entries = all.flatMap((placed) => {
    const section = sectionOf(placed, bars, now);
    return section ? [{ placed, section }] : [];
  });
  return ORDER.flatMap((section) => entries.filter((entry) => entry.section === section));
};

/** `page` counts from 0. One that is gone by now is the last one. */
export function pageOf<T>(
  all: readonly T[],
  page: number,
): { page: number; first: number; items: readonly T[]; hasMore: boolean } {
  const last = Math.max(0, Math.ceil(all.length / PAGE) - 1);
  const at = Math.min(page, last);
  return { page: at, first: at * PAGE, items: all.slice(at * PAGE, (at + 1) * PAGE), hasMore: at < last };
}
