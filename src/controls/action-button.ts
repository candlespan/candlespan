import { button, BUTTON_HEIGHT, nameButton } from './button.ts';
import { BUTTON_BORDER, BUTTON_FILL } from './capsule.ts';
import { shielded } from './element.ts';
import { icon } from './icons.ts';
import { setState, type Rest } from './state.ts';

/** 'primary': the one that a page wants to be pressed. */
export type ButtonLook = 'quiet' | 'primary';

export interface ActionContent {
  readonly label: string;
  /** The `d` of an SVG path of lines, drawn in a square of 24. */
  readonly icon?: string | undefined;
  /** The label is only its name then, for a screen reader and under the mouse. */
  readonly iconOnly: boolean;
  readonly look: ButtonLook;
  /** It can still have the focus, or that would be nowhere when it changes. */
  readonly disabled: boolean;
  readonly busy: boolean;
  /** Of a switch. Undefined: it is none. */
  readonly pressed?: boolean | undefined;
}

const LOOKS: Record<ButtonLook, Rest> = {
  quiet: { border: BUTTON_BORDER, fill: BUTTON_FILL },
  primary: { fill: 'primary', color: 'primary-foreground', main: true },
};

/** A button that does something of the page. `press` is not called while it is busy or disabled. */
export function actionButton(press: () => void): {
  readonly element: HTMLButtonElement;
  show(content: ActionContent): void;
} {
  const rest: Rest = {};
  const element = button(null, {}, rest);
  element.style.minWidth = BUTTON_HEIGHT;
  let content: ActionContent;
  element.addEventListener('click', () => content.busy || content.disabled || press());
  return {
    element,
    show(next) {
      content = next;
      const { label, icon: path, iconOnly, look, disabled, busy, pressed } = next;
      element.replaceChildren();
      if (path) {
        icon(element, path, { pointerEvents: 'none' }, 24);
      }
      if (!iconOnly) {
        shielded(element, 'span', { pointerEvents: 'none', whiteSpace: 'nowrap' }).textContent = label;
      }
      Object.assign(element.style, {
        padding: iconOnly ? '0' : '3px 13px',
        cursor: disabled || busy ? 'default' : 'pointer',
      });
      if (iconOnly) {
        nameButton(element, label);
      } else {
        for (const name of ['title', 'aria-label']) {
          element.removeAttribute(name);
        }
      }
      if (pressed === undefined) {
        element.removeAttribute('aria-pressed');
      } else {
        element.setAttribute('aria-pressed', String(pressed));
      }
      Object.assign(rest, { border: undefined, color: undefined, main: false }, LOOKS[look]);
      setState(element, 'aria-disabled', disabled);
      setState(element, 'aria-busy', busy);
    },
  };
}
