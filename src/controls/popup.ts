import { FONT, hasTouch } from './button.ts';
import { leaveCapsule } from './capsule.ts';
import { shadow, shielded } from './element.ts';
import { markOpen } from './open-mark.ts';
import { drawState } from './state.ts';

/** The space that a popup leaves to the edges of the chart. */
export const GAP = 8;

/** From the edge of a popup to the items in it. */
export const EDGE = 5;

/** Of a popup, larger where a finger is used. */
const corner = () => (hasTouch() ? 'calc(var(--candlespan-radius) * 1.375)' : 'var(--candlespan-radius)');

/** Of what lies in it next to the edge. */
export const innerCorner = () => `max(0px, ${corner()} - ${EDGE}px)`;

/**
 * A box over the chart. It scrolls if it is not high enough. The chart shines through if the theme has it so, unless it is
 * `solid`, as a question that matters has to be.
 */
export function popup(
  parent: HTMLElement | null,
  style: Partial<CSSStyleDeclaration>,
  attributes: Record<string, string>,
  solid = false,
): HTMLElement {
  const created = shielded(
    parent,
    'div',
    {
      ...FONT,
      display: 'flex',
      flexDirection: 'column',
      position: 'absolute',
      overflow: 'auto',
      overscrollBehavior: 'contain',
      border: '1px solid transparent',
      borderRadius: corner(),
      ...shadow('0 0 0 0.5px rgb(0 0 0 / 0.16), 0 10px 30px -6px rgb(0 0 0 / 0.3)'),
      ...style,
    },
    attributes,
  );
  markOpen(created);
  leaveCapsule(created);
  drawState(created, solid ? { border: 'border', fill: 'popover' } : { border: 'surface-edge', fill: 'surface' });
  if (solid) {
    return created;
  }
  const { style: own } = created;
  for (const name of ['backdrop-filter', '-webkit-backdrop-filter']) {
    own.setProperty(name, 'var(--candlespan-surface-filter)');
  }
  // For all that stands on it.
  own.setProperty('--candlespan-muted-foreground', 'var(--candlespan-surface-muted)');
  own.setProperty('--candlespan-field', 'var(--candlespan-surface-field)');
  return created;
}

/**
 * The place of a popup that opens from the row above the chart, or upwards from the dock below it: a little beside its
 * controls, and inside of the chart, because the page may cut off what is outside. In an element of the page the page can
 * set the custom properties, and else it opens down from what has the `position` there.
 */
export const fromRow = (width: number, left: string): Partial<CSSStyleDeclaration> => ({
  top: 'var(--candlespan-popup-top, calc(100% - 2px))',
  bottom: 'var(--candlespan-popup-bottom, auto)',
  left: `var(--candlespan-popup-left, max(${GAP}px, min(${left}, 100% - ${width + GAP}px)))`,
  width: `${width}px`,
  maxWidth: `var(--candlespan-popup-width, calc(100% - ${2 * GAP}px))`,
  maxHeight: `calc(var(--candlespan-height, 60vh) - ${GAP - 2}px)`,
});

/** The same for one that begins at the left end of a button. */
export function fromButton(width: number, opener: HTMLElement): Partial<CSSStyleDeclaration> {
  const row = opener.offsetParent as HTMLElement | null;
  // The button can have gone into the list of `more` meanwhile. What opens has its place from the dock then.
  if (!row) {
    return fromRow(width, '0px');
  }
  // Not `offsetLeft`: the dock can be pushed sideways.
  const [of, own] = [row.getBoundingClientRect(), opener.getBoundingClientRect()];
  // The page may show the chart larger or smaller than it is.
  return fromRow(width, `${((own.left - of.left) * row.offsetWidth) / of.width}px`);
}

/** Not when it closes: then it has to be gone at once. */
export function fadeIn(popup: HTMLElement): void {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    popup.animate({ opacity: [0, 1] }, 100);
  }
}

/** Of an item in a list. */
export const itemStyle = (): Partial<CSSStyleDeclaration> => ({
  display: 'flex',
  flex: 'none',
  width: '100%',
  minHeight: hasTouch() ? '44px' : '34px',
  padding: '6px 10px',
  borderRadius: innerCorner(),
  outlineOffset: '-1px',
  textAlign: 'left',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
});

/** `next` is what Enter would take. It has a line too, which stays with forced colors, where backgrounds are left out. */
export function markItem({ style }: HTMLElement, mark: 'next' | 'hovered' | 'none'): void {
  style.background = mark === 'none' ? 'transparent' : 'var(--candlespan-accent)';
  style.outline = mark === 'next' ? '1px solid var(--candlespan-ring)' : 'none';
}
