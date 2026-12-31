import { button } from '../controls/button.ts';
import { setText, shielded } from '../controls/element.ts';
import { spokenText } from '../controls/spoken.ts';
import type { ModuleChart } from '../module-types.ts';

const EDGE = 12;

/**
 * Tells at the left edge how many drawings are not shown, because the bars at their start are not loaded. `press` is for a press
 * on it, null if that does nothing. `changed`: it is another number now.
 */
export function addMissingNote(
  { main, text }: Pick<ModuleChart, 'main' | 'text'>,
  { count, press, changed }: { count(): number; press(): (() => void) | null; changed(): void },
): void {
  const element = shielded(null, 'div', { display: 'block' }, { role: 'status', 'data-part': 'drawings-missing' });
  const opener = button(element, {}, { border: 'input', fill: 'popover' });
  opener.style.whiteSpace = 'nowrap';
  opener.addEventListener('click', () => press()?.());
  let shown = 0;
  main.addElement(element, ({ height }) => {
    const missing = count();
    if (missing !== shown) {
      shown = missing;
      // Not now: the chart is in the middle of a frame.
      queueMicrotask(changed);
    }
    if (!missing) {
      return null;
    }
    setText(opener, text('Drawings that start earlier: {count}', { count: missing }));
    opener.disabled = press() === null;
    return { x: EDGE, y: (height - element.offsetHeight) / 2 };
  });
}

/** Returns what says a text to screen readers, the same one again too. */
export function addSpokenText({ addElement }: Pick<ModuleChart, 'addElement'>): (text: string) => void {
  const root = shielded(null, 'div', { display: 'block' });
  const spoken = spokenText(root, { 'aria-live': 'polite', 'data-part': 'drawings-spoken' });
  // Not in the plot: while a drawing is made nothing there is read.
  addElement('over', root);
  return (text) => {
    // Another text by a character that nobody hears, or the same one again would not be announced.
    spoken.textContent = spoken.textContent === text ? `${text}\u00a0` : text;
  };
}
