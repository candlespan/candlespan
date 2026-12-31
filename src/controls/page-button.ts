import type { ModuleChart } from '../module-types.ts';
import { actionButton, type ButtonLook } from './action-button.ts';
import { setKind } from './capsule.ts';
import { focusedIn } from './element.ts';
import { foldable, type Folded } from './folded.ts';
import { isPlace, noPlace, type ControlPlace } from './place.ts';
import { setState } from './state.ts';

/** How a button of the page looks, and where it stands. */
export interface ButtonOptions {
  /** Translated if the language has it. */
  label: string;
  /** The `d` of an SVG path of lines, drawn in a square of 24. */
  icon?: string | undefined;
  /** Shows only the icon. The label stays its name, for a screen reader and under the mouse. */
  iconOnly?: boolean | undefined;
  /** 'end': the right end of the row above the chart, or the dock below a narrow one. Or an element of the page. Default 'end'. */
  place?: ControlPlace | undefined;
  /** Default 'quiet'. 'primary' is for one button at most. */
  look?: ButtonLook | undefined;
  /** Default false. */
  disabled?: boolean | undefined;
}

/** `pressed` is for a switch. */
export type ButtonSettings = Required<Omit<ButtonOptions, 'icon'>> & {
  icon?: string | undefined;
  pressed?: boolean | undefined;
};

const DEFAULTS: Partial<ButtonSettings> = Object.freeze({
  iconOnly: false,
  place: 'end',
  look: 'quiet',
  disabled: false,
});
const KNOWN = ['label', 'icon', 'iconOnly', 'place', 'look', 'disabled', 'pressed'] as const;

/** `current` with `changes`, where undefined is the default. Throws what `wrong` makes of the reason. */
export function buttonSettings(
  wrong: (reason: string) => TypeError,
  current: Partial<ButtonSettings> | undefined,
  changes: Partial<ButtonSettings>,
): ButtonSettings {
  if (typeof changes !== 'object' || changes === null) {
    throw wrong('options must be an object');
  }
  const unknown = Object.keys(changes).find((key) => !(KNOWN as readonly string[]).includes(key));
  if (unknown !== undefined) {
    throw wrong(`unknown option "${unknown}"`);
  }
  const next: Partial<ButtonSettings> = { ...DEFAULTS, ...current };
  for (const key of KNOWN) {
    if (key in changes) {
      Object.assign(next, { [key]: changes[key] ?? DEFAULTS[key] });
    }
  }
  const { label, icon, iconOnly, place, look, disabled, pressed } = next;
  if (typeof label !== 'string' || !label.trim()) {
    throw wrong('"label" must be a text, also for a button with only an icon');
  }
  if (icon !== undefined && (typeof icon !== 'string' || !/^\s*m/i.test(icon))) {
    throw wrong('"icon" must be the "d" of an SVG path');
  }
  if (iconOnly && !icon) {
    throw wrong('"iconOnly" needs an "icon"');
  }
  if (!isPlace(place)) {
    throw wrong(noPlace(place));
  }
  if (look !== 'quiet' && look !== 'primary') {
    throw wrong(`"look" must be "quiet" or "primary", got "${String(look)}"`);
  }
  for (const [key, value] of Object.entries({ iconOnly, disabled, pressed: pressed ?? false })) {
    if (typeof value !== 'boolean') {
      throw wrong(`"${key}" must be true or false`);
    }
  }
  return next as ButtonSettings;
}

export interface PageButton {
  readonly element: HTMLButtonElement;
  /** Null takes it away. `open`: of what it opens. `note`: more about it, in the list "More". */
  show(settings: ButtonSettings | null, state?: { busy?: boolean; open?: boolean; note?: string | undefined }): void;
}

/** A button of the page around the chart. `press` is not called while it is busy or disabled. */
export function pageButton(
  { addElement, text }: Pick<ModuleChart, 'addElement' | 'text'>,
  press: () => void,
): PageButton {
  const { element, show } = actionButton(press);
  let place: ButtonSettings['place'] | undefined;
  let remove = () => {};
  let now: ButtonSettings | undefined;
  let state: { busy?: boolean; note?: string | undefined } = {};
  const folded: Folded = {
    look: () => ({
      label: element.ariaLabel ?? element.textContent,
      icon: now!.icon,
      note: state.note,
      off: now!.disabled || state.busy ? (state.note ?? '') : undefined,
      pressed: now!.pressed,
    }),
    press: () => press(),
    hide: (isHidden) => void (element.style.display = isHidden ? 'none' : 'flex'),
  };
  return {
    element,
    show(settings, { busy = false, open, note } = {}) {
      state = { busy, note };
      now = settings ?? now;
      const isPrimary = now?.look === 'primary';
      foldable(element, isPrimary ? null : folded);
      const { kind } = element.dataset;
      setKind(element, isPrimary ? undefined : now?.iconOnly ? 'icon' : 'word');
      if (settings) {
        show({ ...settings, label: text(settings.label), busy });
      }
      if (open !== undefined) {
        setState(element, 'aria-expanded', open);
      }
      // One of another kind goes out of its capsule, or into the one beside it.
      if (settings?.place === place && element.dataset.kind === kind) {
        return;
      }
      const hadFocus = focusedIn(element) === element;
      const before = remove;
      place = settings?.place;
      remove = () => {};
      before();
      if (!settings) {
        return;
      }
      remove = addElement(settings.place, element);
      if (hadFocus) {
        element.focus({ preventScroll: true });
      }
    },
  };
}
