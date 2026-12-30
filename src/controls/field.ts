import { FONT, hasTouch } from './button.ts';
import { shielded } from './element.ts';
import { innerCorner } from './popup.ts';
import { drawState, type Rest } from './state.ts';

/** A text field, or one of another type with that in `attributes`. */
export function field(
  parent: HTMLElement | null,
  style: Partial<CSSStyleDeclaration>,
  attributes: Record<string, string>,
  rest: Rest = { border: 'input', fill: 'field' },
): HTMLInputElement {
  const created = shielded(
    parent,
    'input',
    {
      ...FONT,
      display: 'block',
      width: '100%',
      height: hasTouch() ? '36px' : '28px',
      minWidth: '0',
      padding: '0 9px',
      border: '1px solid transparent',
      borderRadius: innerCorner(),
      cursor: 'text',
      textOverflow: 'ellipsis',
      ...style,
    },
    { type: 'text', autocomplete: 'off', ...attributes },
  );
  drawState(created, rest);
  return created;
}

/** Below this size an iPhone zooms the page in. */
export const forFingers = (): Partial<CSSStyleDeclaration> => (hasTouch() ? { fontSize: '16px' } : {});

/** What a field for a color shows: over what the browser paints, which is another thing in each. `place` has a `position`. */
export const swatchOver = (place: HTMLElement): HTMLElement =>
  shielded(place, 'span', {
    display: 'block',
    position: 'absolute',
    inset: '4px',
    pointerEvents: 'none',
    borderRadius: `max(0px, ${innerCorner()} - 4px)`,
    // Or high contrast would hide the color that it is about.
    forcedColorAdjust: 'none',
  });
