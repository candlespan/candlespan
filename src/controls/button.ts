import { BUTTON_BORDER, BUTTON_FILL, BUTTON_HEIGHT, BUTTON_RADIUS } from './capsule.ts';
import { setText, shielded } from './element.ts';
import { icon } from './icons.ts';
import { drawState, type Rest } from './state.ts';

/** Whether a finger can be used here, which needs larger targets. */
export const hasTouch = () => matchMedia('(any-pointer: coarse)').matches;

/** Of the text in a control. */
export const FONT = { fontSize: '13px', lineHeight: '20px' };

export { BUTTON_HEIGHT, BUTTON_RADIUS };

function create(
  parent: HTMLElement | null,
  style: Partial<CSSStyleDeclaration>,
  rest: Rest,
  attributes: Record<string, string>,
) {
  const created = shielded(
    parent,
    'button',
    {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: 'none',
      border: '1px solid transparent',
      cursor: 'pointer',
      ...style,
    },
    { type: 'button', ...attributes },
  );
  drawState(created, rest);
  // A held Enter would press this one again and again, and then what comes next.
  created.addEventListener('keydown', (event) => event.key === 'Enter' && event.repeat && event.preventDefault());
  return created;
}

export function button(
  parent: HTMLElement | null,
  attributes: Record<string, string> = {},
  rest: Rest = { border: BUTTON_BORDER, fill: BUTTON_FILL },
): HTMLButtonElement {
  const style = {
    ...FONT,
    gap: '6px',
    minHeight: BUTTON_HEIGHT,
    padding: '3px 13px',
    fontWeight: '500',
    borderRadius: BUTTON_RADIUS,
  };
  return create(parent, style, rest, attributes);
}

/** A button that is nothing but its icon, drawn in a square of `box`. `label` is its name and what the mouse tells. */
export function iconButton(parent: HTMLElement | null, path: string, label = '', box: 16 | 24 = 16): HTMLButtonElement {
  const size = hasTouch() ? '32px' : '24px';
  const style = { width: size, height: size, minWidth: size, minHeight: size, borderRadius: BUTTON_RADIUS };
  const created = create(parent, style, { color: 'muted-foreground' }, {});
  nameButton(created, label);
  icon(created, path, {}, box);
  return created;
}

/** As high as `iconButton`, with a word in the place of the picture. */
export function wordButton(parent: HTMLElement | null, label: string): HTMLButtonElement {
  const height = hasTouch() ? '32px' : '24px';
  const style = { ...FONT, height, minHeight: height, padding: '0 8px', borderRadius: BUTTON_RADIUS };
  const created = create(parent, style, { border: 'input' }, {});
  setText(created, label);
  return created;
}

export function nameButton(button: HTMLButtonElement, label: string): void {
  if (button.title === label) {
    return;
  }
  button.title = label;
  button.setAttribute('aria-label', label);
}
