import type { ScriptBar } from './script-bar.ts';

export type Unit = 'day' | 'week' | 'month';
/** What the text of a program names of a bar: the largest unit of the calendar, and the volume. */
export interface Uses {
  readonly unit: Unit | null;
  readonly volume: boolean;
}

/** A word too many, in a comment or of a variable, makes a script begin at the next whole day, and nothing worse. */
export function usesOf(text: string): Uses {
  const has = (names: RegExp) => names.test(text);
  const unit = has(/\bnewMonth\b/)
    ? 'month'
    : has(/\b(weekday|newWeek)\b/)
      ? 'week'
      : has(/\b(date|hour|minute|newDay)\b/)
        ? 'day'
        : null;
  return { unit, volume: has(/\bvolume\b/) };
}

const BEGINS = { day: 'newDay', week: 'newWeek', month: 'newMonth' } as const;

/** The first bar from `from` on that begins such a unit and has a bar before it, -1 for none. */
export function beginsAt(bars: readonly ScriptBar[], from: number, unit: Unit): number {
  for (let i = Math.max(1, from); i < bars.length; i++) {
    if (bars[i]![BEGINS[unit]]) {
      return i;
    }
  }
  return -1;
}
