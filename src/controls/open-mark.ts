/** Since when an element is open that closes with Escape, by `performance.now()`. `Chart.closeTop` looks for it. */
export const OPEN = 'data-candlespan-open';

/** Again whenever it opens. What is hidden does not count. */
export const markOpen = (element: HTMLElement): void => element.setAttribute(OPEN, String(performance.now()));
