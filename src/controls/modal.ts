import { shielded } from './element.ts';
import { popup } from './popup.ts';

/** CSS pixels of the window. Below it a dialog is a sheet at the lower edge. */
const NARROW = 640;

export interface Modal {
  /** All of the window. In the page by `addElement('over', …)`, and hidden until `layOut`. */
  readonly dialog: HTMLDialogElement;
  /** What a press beside the card falls on. */
  readonly shade: HTMLElement;
  readonly card: HTMLElement;
  /** `width`: of the card where there is room, CSS pixels. Again when the window has another size. */
  layOut(width: number): void;
}

/** A dialog over everything, in the look of the chart. Who makes it opens and closes it. */
export function createModal(): Modal {
  // All of the window, with the dark area in it: `::backdrop` can only be styled by a style sheet, which a strict CSP forbids.
  const dialog = shielded(null, 'dialog', {
    ...{
      display: 'none',
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      maxWidth: 'none',
      maxHeight: 'none',
    },
    ...{ overflow: 'hidden', background: 'transparent', color: 'inherit', outline: 'none' },
  });
  const shade = shielded(dialog, 'div', {
    display: 'block',
    position: 'absolute',
    inset: '0',
    background: 'rgb(0 0 0 / 0.5)',
  });
  // Solid: money can be about what is written in it.
  const card = popup(
    dialog,
    {
      position: 'relative',
      gap: '12px',
      padding: '18px',
      fontSize: '14px',
      boxSizing: 'border-box',
      overflowWrap: 'anywhere',
    },
    { 'data-part': 'dialog' },
    true,
  );
  return {
    ...{ dialog, shade, card },
    layOut(wanted) {
      // What a keyboard on the screen leaves.
      const { width, height, offsetTop } = window.visualViewport ?? {
        width: innerWidth,
        height: innerHeight,
        offsetTop: 0,
      };
      const isSheet = width < NARROW;
      const corner = 'calc(var(--candlespan-radius) * 1.375)';
      Object.assign(dialog.style, {
        display: 'grid',
        ...{ top: `${offsetTop}px`, height: `${height}px` },
        placeItems: isSheet ? 'end stretch' : 'center',
      });
      Object.assign(card.style, {
        width: isSheet ? '100%' : `min(${wanted}px, 100% - 32px)`,
        maxHeight: `${height - 32}px`,
        borderRadius: isSheet ? `${corner} ${corner} 0 0` : corner,
      });
    },
  };
}
