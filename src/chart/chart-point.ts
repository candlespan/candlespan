/**
 * Where a pointer is, in CSS pixels of the chart from its top left. `scale` turns screen pixels into chart pixels:
 * an ancestor with a transform (a zoomed dashboard) makes the two differ.
 */
export function chartPoint(
  root: HTMLElement,
  event: Pick<MouseEvent, 'clientX' | 'clientY' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>,
) {
  const rect = root.getBoundingClientRect();
  const style = getComputedStyle(root);
  // shortcut: handles scaling only, a rotated or skewed ancestor needs the inverse of the whole transform matrix.
  const scaleX = parseFloat(style.width) / rect.width || 1;
  const scaleY = parseFloat(style.height) / rect.height || 1;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
    scale: scaleX,
    // No platform is guessed: a click with Ctrl is the right button on a Mac.
    keys: { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, alt: event.altKey },
  };
}
