import { button, BUTTON_RADIUS, hasTouch, iconButton } from './button.ts';
import { cellsOf, clamped, firstDayOfWeek, isOutside, moved, PAGES, pageOf, type Level } from './date-picker/pages.ts';
import { focusedIn, setText, shielded } from './element.ts';
import { DOWN, icon } from './icons.ts';
import { createPressGuard } from './meant.ts';
import { smallDialog, type SmallDialog } from './small-dialog.ts';
import { setState } from './state.ts';

/** The texts are translated already. Days are 'YYYY-MM-DD'. */
export interface DatePickerContent {
  readonly title: string;
  readonly start: string | null; // the picked day
  readonly min: string;
  readonly max: string;
  readonly today: string;
  readonly locale: string | undefined; // of the names, the numbers and the first day of a week
  readonly texts: { readonly today: string; readonly earlier: string; readonly later: string };
}

const LEFT = 'M9.5 4.5 6 8l3.5 3.5';
const RIGHT = 'M6.5 4.5 10 8l-3.5 3.5';

/** What the button with the name of the page leads to. */
const UP: Readonly<Record<Level, Level>> = { days: 'months', months: 'years', years: 'days' };

/** Without `Temporal` there is no calendar. Safari has it from 27.3 on. */
export const hasDatePicker = () => typeof Temporal === 'object';

export const datePickerWidth = () => (hasTouch() ? 338 : 302);

/**
 * A calendar in a small dialog. A press on a day picks it and closes the dialog. The name of the month leads to all
 * months, and from there to the years. `host`, `style` and `close` are as those of `smallDialog`.
 */
export function openDatePicker(
  host: HTMLElement,
  style: Partial<CSSStyleDeclaration>,
  { title, start, locale, texts, ...content }: DatePickerContent,
  on: { pick(day: string): void; close(hadFocus: boolean): void },
): SmallDialog {
  const { PlainDate } = Temporal;
  const bounds = { min: PlainDate.from(content.min), max: PlainDate.from(content.max) };
  const today = PlainDate.from(content.today);
  const picked = start === null ? null : PlainDate.from(start);
  const layout = { firstDay: firstDayOfWeek(locale), lastYear: bounds.max.year };
  const size = hasTouch() ? 44 : 36;
  const { meant, opened } = createPressGuard();

  let level: Level = 'days';
  let at = clamped(picked ?? today, bounds); // has the focus, or gets it
  let cells: { readonly from: Temporal.PlainDate; readonly element: HTMLButtonElement }[] = [];
  let drawn = ''; // the page of `cells`

  // Not the calendar of the locale: the time axis has this one too. `toLocaleString` of a PlainDate has '2026/3' in Japanese.
  const write = (day: Temporal.PlainDate, look: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...look }).format(
      Date.UTC(day.year, day.month - 1, day.day),
    );

  const { dialog, id, close, show } = smallDialog(host, style, title, on.close);
  const press = (element: HTMLButtonElement, run: () => void) =>
    element.addEventListener(
      'click',
      (event) => meant(event) && element.getAttribute('aria-disabled') !== 'true' && run(),
    );

  const head = shielded(dialog, 'div', { display: 'flex', flex: 'none', alignItems: 'center', paddingBottom: '4px' });
  const up = button(head, {}, {});
  Object.assign(up.style, {
    flex: '0 1 auto',
    minWidth: '0',
    margin: '0 auto 0 -8px',
    padding: '3px 8px',
    fontWeight: '600',
  });
  const name = shielded(
    up,
    'span',
    {
      display: 'block',
      minWidth: '0',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      pointerEvents: 'none',
    },
    { id: `${id}-page`, 'aria-live': 'polite' },
  );
  icon(up, DOWN, { color: 'var(--candlespan-muted-foreground)', pointerEvents: 'none' });
  const now = button(head, {}, {});
  setText(now, texts.today);
  now.style.padding = '3px 10px';
  const [earlier, later] = [iconButton(head, LEFT, texts.earlier), iconButton(head, RIGHT, texts.later)];
  for (const each of [earlier, later]) {
    Object.assign(each.style, { width: `${size}px`, height: `${size}px` });
  }
  for (const each of [up, now]) {
    each.style.minHeight = `${size}px`;
  }

  const grid = shielded(
    dialog,
    'div',
    { display: 'flex', flex: 'none', flexDirection: 'column', height: `${6 * size + 24}px` },
    { role: 'grid', 'aria-labelledby': `${id}-page` },
  );

  const pick = (day: Temporal.PlainDate) => {
    close();
    on.pick(day.toString());
  };

  /** What a cell writes, and its whole name where that says less. */
  const labels: Record<Level, (day: Temporal.PlainDate) => [string, string?]> = {
    days: (day) => [new Intl.NumberFormat(locale).format(day.day), write(day, { dateStyle: 'full' })],
    months: (day) => [write(day, { month: 'short' }), write(day, { month: 'long', year: 'numeric' })],
    years: (day) => [write(day, { year: 'numeric' })],
  };

  const addRow = (columns: number) =>
    shielded(
      grid,
      'div',
      { display: 'grid', flex: '1', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` },
      { role: 'row' },
    );

  const create = (row: HTMLElement, from: Temporal.PlainDate) => {
    const { step } = PAGES[level];
    const isIn = (day: Temporal.PlainDate | null) =>
      day !== null &&
      (level === 'days' ? day.equals(from) : day.year === from.year && (level === 'years' || day.month === from.month));
    const [text, whole] = labels[level](from);
    const isPicked = isIn(picked);
    const isBeside = level === 'days' && from.month !== at.month;
    const element = button(
      row,
      { role: 'gridcell', tabindex: '-1', 'aria-selected': String(isPicked), ...(whole && { 'aria-label': whole }) },
      // The border stays with forced colors, where backgrounds are left out.
      isPicked
        ? { border: 'primary', fill: 'primary', color: 'primary-foreground', main: true }
        : isBeside
          ? { color: 'muted-foreground' }
          : {},
    );
    Object.assign(element.style, {
      minWidth: '0',
      minHeight: '0',
      padding: '0',
      borderRadius: BUTTON_RADIUS,
      fontVariantNumeric: 'tabular-nums',
    });
    setText(element, text);
    if (isIn(today)) {
      element.setAttribute('aria-current', 'date');
      Object.assign(element.style, { fontWeight: '700', textDecoration: 'underline', textUnderlineOffset: '4px' });
    }
    if (isOutside(from, step, bounds)) {
      setState(element, 'aria-disabled', true);
    }
    press(element, () => {
      if (level === 'days') {
        return pick(from);
      }
      // The same day of the month, as far as that one has it.
      go(
        from.with({ day: at.day, month: level === 'years' ? at.month : from.month }),
        level === 'years' ? 'months' : 'days',
        true,
      );
    });
    return { from, element };
  };

  const draw = () => {
    const { columns, turn } = PAGES[level];
    const page = pageOf(at, level, layout);
    const next = page.add(turn);
    const last = next.subtract({ days: 1 });
    const year = { year: 'numeric' } as const;
    setText(
      name,
      level === 'days'
        ? write(at, { month: 'long', ...year })
        : level === 'months'
          ? write(at, year)
          : `${write(page, year)} – ${write(last, year)}`,
    );
    setState(earlier, 'aria-disabled', isOutside(page.subtract(turn), turn, bounds));
    setState(later, 'aria-disabled', isOutside(next, turn, bounds));
    grid.replaceChildren();
    const days = cellsOf(at, level, layout);
    if (level === 'days') {
      const names = addRow(columns);
      Object.assign(names.style, {
        flex: 'none',
        height: '24px',
        alignItems: 'center',
        fontSize: '12px',
        color: 'var(--candlespan-muted-foreground)',
      });
      for (const day of days.slice(0, columns)) {
        const look = { display: 'block', textAlign: 'center' } as const;
        shielded(names, 'div', look, {
          role: 'columnheader',
          'aria-label': write(day, { weekday: 'long' }),
        }).textContent = write(day, { weekday: 'narrow' });
      }
    }
    let row: HTMLElement;
    cells = days.map((from, i) => create(i % columns ? row : (row = addRow(columns)), from));
  };

  /** The cell that has `at`: the last one that begins by then. */
  const current = () => cells.filter(({ from }) => PlainDate.compare(from, at) <= 0).at(-1)!.element;

  /** The same, in sight. In a low chart that scrolls the dialog, and never the page. */
  const shown = () => {
    const cell = current();
    const { offsetTop: top, offsetHeight: height } = cell;
    dialog.scrollTop = Math.min(top, Math.max(dialog.scrollTop, top + height - dialog.clientHeight));
    return cell;
  };

  const go = (day: Temporal.PlainDate, nextLevel = level, withFocus = false) => {
    at = clamped(day, bounds);
    level = nextLevel;
    const page = `${level} ${pageOf(at, level, layout)}`;
    if (page !== drawn) {
      // Or the focus would be nowhere, and a dialog of the page that keeps it would take it.
      if (grid.contains(focusedIn(grid))) {
        dialog.focus({ preventScroll: true });
      }
      draw();
      drawn = page;
    }
    const cell = current();
    for (const { element } of cells) {
      element.tabIndex = element === cell ? 0 : -1;
    }
    if (withFocus) {
      shown().focus({ preventScroll: true });
    }
  };

  press(up, () => go(at, UP[level]));
  press(earlier, () => go(at.subtract(PAGES[level].turn)));
  press(later, () => go(at.add(PAGES[level].turn)));
  press(now, () => pick(today));
  grid.addEventListener('keydown', (event) => {
    const { key, shiftKey, ctrlKey, metaKey, altKey } = event;
    const day = ctrlKey || metaKey || altKey ? null : moved(at, level, key, shiftKey, layout);
    if (!day) {
      return;
    }
    // Not for the page, which would scroll.
    event.preventDefault();
    event.stopPropagation();
    go(day, level, true);
  });

  go(at);
  opened(false);
  return show(shown);
}
