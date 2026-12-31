import { actionButton } from '../controls/action-button.ts';
import { datePickerWidth, hasDatePicker, openDatePicker } from '../controls/date-picker.ts';
import { setKind } from '../controls/capsule.ts';
import { shielded } from '../controls/element.ts';
import { foldable } from '../controls/folded.ts';
import type { MenuOpener } from '../controls/menu-button.ts';
import { fromButton } from '../controls/popup.ts';
import type { SmallDialog } from '../controls/small-dialog.ts';
import { setState } from '../controls/state.ts';
import { openValueForm } from '../controls/value-form.ts';
import type { ModuleChart } from '../module-types.ts';
import { isDay } from '../time/periods.ts';

const CALENDAR = 'M4 6.5h16v13H4zM4 10.5h16M8.5 4v4M15.5 4v4'; // drawn in a square of 24

/** Days are 'YYYY-MM-DD'. */
export interface Days {
  readonly start: string; // where the chart is
  readonly min: string;
  readonly max: string; // today
  readonly locale: string | undefined;
}

export interface DateButton {
  readonly element: HTMLElement;
  readonly opener: MenuOpener;
  readonly isOpen: boolean;
  /** Again at another place if it is open. */
  open(at: MenuOpener): void;
  /** In the language of now. */
  draw(): void;
  close(): void;
}

/** A button that asks for a day. `days`: null while there is nothing to choose from. */
export function dateButton(
  text: ModuleChart['text'],
  days: () => Days | null,
  pick: (day: string) => void,
): DateButton {
  const root = shielded(null, 'div', { display: 'block' });
  setKind(root, 'icon');
  let open: SmallDialog | undefined;
  const { element: opener, show } = actionButton(() => {
    if (!open) {
      return ask(own);
    }
    open.close();
    // In Safari the press has taken it from the dialog and has given it to nobody.
    own.focus();
  });
  const own: MenuOpener = {
    host: root,
    place: (width) => fromButton(width, opener),
    focus: () => opener.focus({ preventScroll: true }),
  };
  foldable(root, {
    look: () => ({ label: text('Go to a date'), icon: CALENDAR }),
    press: (at) => ask(at),
    close: () => open?.close(),
    hide: (isHidden) => void (opener.style.display = isHidden ? 'none' : 'flex'),
  });
  root.append(opener);
  opener.setAttribute('aria-haspopup', 'dialog');

  const ask = ({ host, place, focus }: MenuOpener) => {
    const range = days();
    if (!range) {
      return;
    }
    open?.close();
    const { start, min, max, locale } = range;
    const title = text('Go to a date');
    const close = (hadFocus: boolean) => {
      open = undefined;
      setState(opener, 'aria-expanded', false);
      if (hadFocus) {
        focus();
      }
    };
    if (hasDatePicker()) {
      const texts = { today: text('Today'), earlier: text('Earlier'), later: text('Later') };
      open = openDatePicker(
        host,
        place(datePickerWidth()),
        { title, start, min, max, today: max, locale, texts },
        { pick, close },
      );
    } else {
      // The placeholder is for a browser without a date field.
      const attributes = { type: 'date', min, max, placeholder: 'YYYY-MM-DD' };
      open = openValueForm(
        host,
        place(290),
        { title, take: text('Go'), start, attributes },
        {
          take(day) {
            if (!isDay(day)) {
              return text('Not a date');
            }
            pick(day);
            return null;
          },
          close,
        },
      );
    }
    setState(opener, 'aria-expanded', true);
  };

  return {
    element: root,
    opener: own,
    get isOpen() {
      return open !== undefined;
    },
    open: ask,
    draw() {
      show({
        label: text('Go to a date'),
        icon: CALENDAR,
        iconOnly: true,
        look: 'quiet',
        disabled: false,
        busy: false,
      });
      open?.close();
    },
    close: () => open?.close(),
  };
}
