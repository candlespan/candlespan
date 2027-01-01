import { GAP } from './popup.ts';

/**
 * Puts a popup over everything, so that no form cuts it off: below its `field`, or above it where there is more room. It
 * calls `close` when the field moves. In a browser that puts nothing over everything it stands just below the field.
 */
export function overAll(popup: HTMLElement, field: HTMLElement, close: () => void, signal: AbortSignal): void {
  if ('showPopover' in popup) {
    popup.style.position = 'fixed';
    popup.popover = 'manual';
    popup.showPopover();
  }
  // A press in it that hits no control is none on the label around the field, which would press the field.
  popup.addEventListener('click', (event) => event.preventDefault());
  layOut(popup, field);
  const { left, top } = field.getBoundingClientRect();
  const follow = () => {
    const now = field.getBoundingClientRect();
    if (now.left !== left || now.top !== top) {
      close();
    }
  };
  for (const type of ['scroll', 'resize']) {
    addEventListener(type, follow, { capture: true, signal });
  }
}

function layOut(popup: HTMLElement, field: HTMLElement): void {
  const { left, top, bottom, width } = field.getBoundingClientRect();
  const { style } = popup;
  style.minWidth = `${width}px`;
  if (style.position !== 'fixed') {
    return void Object.assign(style, { top: 'calc(100% + 4px)', right: '0', maxHeight: '240px' });
  }
  style.maxWidth = `${innerWidth - 2 * GAP}px`;
  const [above, below] = [top - 4 - GAP, innerHeight - bottom - 4 - GAP];
  const isBelow = popup.offsetHeight <= below || below >= above;
  Object.assign(style, {
    maxHeight: `${isBelow ? below : above}px`,
    left: `${Math.max(GAP, Math.min(left, innerWidth - GAP - popup.offsetWidth))}px`,
    ...(isBelow ? { top: `${bottom + 4}px` } : { bottom: `${innerHeight - top + 4}px` }),
  });
}
