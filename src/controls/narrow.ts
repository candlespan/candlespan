import { shielded } from './element.ts';

/** Below this width of the row above the chart its buttons are short: only the icon, or only a word. CSS pixels. */
export const NARROW = 480;
/** A rail of the page, where no word fits. */
export const RAIL = 120;

/**
 * Tells whether the row is narrower than `limit`, and again after every change. Before the first picture if `host` comes into a visible
 * page in the same task, else one frame after it can be seen. Returns its end.
 */
export function watchNarrow(host: HTMLElement, listener: (narrow: boolean) => void, limit = NARROW): () => void {
  const ruler = shielded(host, 'div', { position: 'absolute', left: '0', right: '0' });
  let last: boolean | undefined;
  const tell = () => {
    const width = ruler.offsetWidth;
    // Without a width it is hidden or gone.
    if (width && width < limit !== last) {
      listener((last = width < limit));
    }
  };
  // By then the caller has put `host` into the page.
  queueMicrotask(tell);
  // Not inside of the observer: a row that breaks into fewer lines gives the chart another height, which is too late for
  // the observer of the chart then, and the browser reports that to the page as an error.
  const observer = new ResizeObserver(() => requestAnimationFrame(tell));
  observer.observe(ruler);
  return () => {
    observer.disconnect();
    ruler.remove();
  };
}
