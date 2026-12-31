import { shielded } from './element.ts';

/** Buttons at the end of the row that stand side by side and are of one kind share one capsule: all words, or all icons. */
export type Kind = 'word' | 'icon';

const LARGER = 'var(--candlespan-button, 1.125)';
/** 36 px, and 48 px in the dock. Less by the edge while it is in a capsule. */
export const BUTTON_HEIGHT = `calc(32px * ${LARGER} - var(--candlespan-inset, 0px))`;

/** Half of the height, so that a button is a capsule, or a circle around an icon, with the usual `controls.radius`. */
export const BUTTON_RADIUS = `calc(var(--candlespan-radius) * ${LARGER})`;

/** Of a button that nothing happens to. In a capsule it has none of its own. */
export const BUTTON_BORDER = 'button-border, var(--candlespan-border)';
export const BUTTON_FILL = 'button-fill, var(--candlespan-field)';

const INSIDE = {
  '--candlespan-button-border': 'transparent',
  '--candlespan-button-fill': 'transparent',
  '--candlespan-inset': '4px',
};

/** For what opens from a button in a capsule: it is none itself. */
export function leaveCapsule({ style }: HTMLElement): void {
  for (const name of Object.keys(INSIDE)) {
    style.setProperty(name, 'initial');
  }
}

/** For an element with a surface of its own. */
export function beCapsule({ style }: HTMLElement): void {
  for (const [name, value] of Object.entries(INSIDE)) {
    style.setProperty(name, value);
  }
}

export function createCapsule(attributes: Record<string, string> = {}): HTMLElement {
  const created = shielded(
    null,
    'div',
    {
      display: 'flex',
      flex: 'none',
      alignItems: 'center',
      padding: '1px',
      border: '1px solid var(--candlespan-border)',
      borderRadius: BUTTON_RADIUS,
      background: 'var(--candlespan-field)',
    },
    attributes,
  );
  beCapsule(created);
  return created;
}

/** Says of which kind a button is. One without a kind stands alone. */
export function setKind(element: HTMLElement, kind: Kind | undefined): void {
  if (kind) {
    element.dataset.kind = kind;
  } else {
    delete element.dataset.kind;
  }
}
