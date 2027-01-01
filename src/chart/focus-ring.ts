import { listen } from './listen.ts';

/**
 * An outline for keyboard focus only. It is an element inside the chart: `:focus-visible` rules need a style element,
 * the root hides what overflows it, and the canvases would cover an inset outline.
 */
export function attachFocusRing(root: HTMLElement): () => void {
  const ring = document.createElement('div');
  ring.setAttribute('data-part', 'focus-ring');
  // The text color of the theme, also with forced colors, which the canvas under it does not follow. From a property:
  // Firefox would still hand down the forced color.
  Object.assign(ring.style, {
    position: 'absolute',
    inset: '0',
    border: '2px solid var(--candlespan-text)',
    forcedColorAdjust: 'none',
    display: 'none',
    pointerEvents: 'none',
  });
  root.append(ring);
  // It replaces the browser's outline, which the canvases would cover.
  root.style.outline = 'none';

  // The focus() a press calls can count as keyboard focus when the focus before it did.
  let pressing = false;
  const released = () => (pressing = false);
  const hide = () => (ring.style.display = 'none');
  const detach = [
    listen(root, {
      pointerdown: () => {
        pressing = true;
        hide();
      },
      focus: () => {
        if (!pressing && root.matches(':focus-visible')) {
          ring.style.display = '';
        }
      },
      // A right press may get no release, a menu takes it.
      blur: () => {
        released();
        hide();
      },
    }),
    // On the window: a press on Retry can be released outside the chart.
    listen(window, { pointerup: released, pointercancel: released }, { capture: true }),
  ];
  return () => {
    detach.forEach((each) => each());
    ring.remove();
    root.style.outline = '';
  };
}
