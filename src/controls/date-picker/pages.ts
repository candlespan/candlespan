type Day = Temporal.PlainDate;

/** What a cell stands for. */
export type Level = 'days' | 'months' | 'years';

export interface Bounds {
  readonly min: Day;
  readonly max: Day;
}

interface Page {
  readonly columns: number;
  readonly count: number; // of the cells
  readonly step: Temporal.DurationLike; // from a cell to the next one
  readonly turn: Temporal.DurationLike; // from a page to the next one
}

/** Six weeks for every month, so that the calendar keeps its height. */
export const PAGES: Readonly<Record<Level, Page>> = {
  days: { columns: 7, count: 42, step: { days: 1 }, turn: { months: 1 } },
  months: { columns: 3, count: 12, step: { months: 1 }, turn: { years: 1 } },
  years: { columns: 4, count: 20, step: { years: 1 }, turn: { years: 20 } },
};

/** How the cells are laid out. */
export interface Layout {
  readonly firstDay: number; // of a week, 1 for Monday to 7 for Sunday
  readonly lastYear: number; // stands at the end of a page of years, so that no page is half empty
}

/** 1 for Monday to 7 for Sunday. */
export function firstDayOfWeek(tag: string | undefined): number {
  const locale = new Intl.Locale(new Intl.DateTimeFormat(tag).resolvedOptions().locale) as Intl.Locale & {
    getWeekInfo?(): { readonly firstDay: number };
  };
  // Firefox has it from 153 on.
  return locale.getWeekInfo?.().firstDay ?? 1;
}

/** The first day that the page is about, without those of the month before that fill its first week. */
export function pageOf(day: Day, level: Level, { lastYear }: Layout): Day {
  if (level === 'days') {
    return day.with({ day: 1 });
  }
  const { count } = PAGES.years;
  const into = level === 'years' ? count - 1 - ((((lastYear - day.year) % count) + count) % count) : 0;
  return day.with({ year: day.year - into, month: 1, day: 1 });
}

/** The first day of every cell. */
export function cellsOf(day: Day, level: Level, layout: Layout): Day[] {
  const { count, step } = PAGES[level];
  const page = pageOf(day, level, layout);
  const start = level === 'days' ? page.subtract({ days: inWeek(page, layout) }) : page;
  // Each from the start: a step from the 31st would lose days.
  return Array.from({ length: count }, (_, i) => start.add(times(step, i)));
}

const inWeek = ({ dayOfWeek }: Day, { firstDay }: Layout) => (dayOfWeek - firstDay + 7) % 7;

const times = (step: Temporal.DurationLike, count: number): Temporal.DurationLike =>
  Object.fromEntries(Object.entries(step).map(([unit, value]) => [unit, (value as number) * count]));

const before = (a: Day, b: Day) => Temporal.PlainDate.compare(a, b) < 0;

export const clamped = (day: Day, { min, max }: Bounds): Day => (before(day, min) ? min : before(max, day) ? max : day);

/** Whether nothing of what begins with `start` and is `size` long can be picked. */
export const isOutside = (start: Day, size: Temporal.DurationLike, { min, max }: Bounds): boolean =>
  before(max, start) || !before(min, start.add(size));

/** Where a key leads from `day`, null for a key that is not about the calendar. */
export function moved(day: Day, level: Level, key: string, shift: boolean, layout: Layout): Day | null {
  const { columns, step, turn } = PAGES[level];
  const by = (count: number) => day.add(times(step, count));
  const far = shift && level === 'days' ? { years: 1 } : turn;
  switch (key) {
    case 'ArrowLeft':
      return by(-1);
    case 'ArrowRight':
      return by(1);
    case 'ArrowUp':
      return by(-columns);
    case 'ArrowDown':
      return by(columns);
    case 'PageUp':
      return day.subtract(far);
    case 'PageDown':
      return day.add(far);
  }
  if (key !== 'Home' && key !== 'End') {
    return null;
  }
  const into =
    level === 'days'
      ? inWeek(day, layout)
      : level === 'months'
        ? day.month - 1
        : day.year - pageOf(day, level, layout).year;
  const column = into % columns;
  return by(key === 'Home' ? -column : columns - 1 - column);
}
