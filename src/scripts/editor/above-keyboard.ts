import type { Clock } from '../../clock.ts';

/** Milliseconds after the text has lost the focus. A press on "Save" takes it, and must still find its button there. */
const LATER = 300;

/**
 * On a phone: while its text has the focus, the panel takes all that the keyboard leaves of the window. Returns the end of it.
 */
export function aboveKeyboard(panel: HTMLElement, host: HTMLElement, clock: Clock): () => void {
  const view = window.visualViewport;
  const before = { position: panel.style.position, width: panel.style.width, height: panel.style.height };
  let isLarge = false;
  let endWait = () => {};
  // The browser scrolls the page below a window that the keyboard has made smaller.
  const place = () => {
    const { width, height, offsetTop, offsetLeft } = view ?? {
      width: innerWidth,
      height: innerHeight,
      offsetTop: 0,
      offsetLeft: 0,
    };
    Object.assign(panel.style, {
      position: 'fixed',
      top: `${offsetTop}px`,
      left: `${offsetLeft}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
  };
  const grow = () => {
    endWait();
    if (isLarge) {
      return;
    }
    isLarge = true;
    place();
    // Over everything of the page, whatever it has around the chart. An older browser leaves it among the parts of the chart.
    panel.showPopover?.();
    for (const type of ['resize', 'scroll']) {
      view?.addEventListener(type, place);
    }
  };
  const shrink = () => {
    endWait();
    if (!isLarge) {
      return;
    }
    isLarge = false;
    for (const type of ['resize', 'scroll']) {
      view?.removeEventListener(type, place);
    }
    if (panel.isConnected) {
      panel.hidePopover?.();
    }
    Object.assign(panel.style, before, { top: '', left: '' });
  };
  const leave = () => {
    endWait();
    endWait = clock.after(LATER, shrink);
  };
  // With `manual` nothing but this closes it.
  panel.popover = 'manual';
  Object.assign(panel.style, {
    margin: '0',
    border: '0',
    color: 'inherit',
    maxWidth: 'none',
    maxHeight: 'none',
    overflow: 'visible',
  });
  // What came out of a save can be longer than what is left of the window.
  host.parentElement!.style.overflow = 'auto';
  host.addEventListener('focusin', grow);
  host.addEventListener('focusout', leave);
  return shrink;
}
