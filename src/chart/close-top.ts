import { OPEN } from '../controls/open-mark.ts';

/**
 * Presses Escape for a phone, which has no such key: in what is open in `parts`, the newest first, until one has taken it.
 * False: there was none.
 */
export function closeTop(parts: readonly HTMLElement[]): boolean {
  const since = (element: Element) => Number(element.getAttribute(OPEN));
  return parts
    .flatMap((part) => [...part.querySelectorAll(`[${OPEN}]`)])
    .filter((element) => element.getClientRects().length)
    .sort((a, b) => since(b) - since(a))
    .some(
      (element) =>
        !element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    );
}
