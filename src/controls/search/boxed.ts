import { focusedIn, shielded } from '../element.ts';
import { onLeave } from '../leave.ts';
import type { MenuOpener } from '../menu-button.ts';
import { popup } from '../popup.ts';
import { spokenText } from '../spoken.ts';
import type { SearchEvents, SearchField } from './field.ts';

const WIDTH = 300;

export interface BoxedSearch {
  readonly field: SearchField;
  /** For a screen reader. */
  readonly news: HTMLElement;
  close(): void;
}

/** A search field in a box of its own, for a page that opens it. `make` gets what ends the field with Escape or with Tab. */
export function boxedSearch(
  { host, place, focus }: MenuOpener,
  make: (leave: NonNullable<SearchEvents['leave']>) => SearchField,
  closed: () => void,
): BoxedSearch {
  const style = place(WIDTH);
  const box = popup(
    host,
    { ...style, overflow: 'visible', padding: '8px', maxHeight: 'none' },
    { 'data-part': 'search-box' },
  );
  // The list of the field goes the same way as the box.
  if (style.bottom && style.bottom !== 'auto') {
    box.style.setProperty('--candlespan-popup-bottom', '0');
  }
  const news = spokenText(box, { 'aria-live': 'polite' });
  const gone = new AbortController();
  // A press decides itself what it closes: one on the button of the page is for the page.
  let isPress = false;
  // With the click it is over: what the page opens then is no press on it.
  for (const type of ['pointerdown', 'keydown', 'click']) {
    addEventListener(type, () => (isPress = type === 'pointerdown'), { capture: true, signal: gone.signal });
  }
  const stay = onLeave([host], () => end(false));
  const end = (hadFocus: boolean) => {
    if (gone.signal.aborted) {
      return;
    }
    gone.abort();
    stay();
    // First, or the focus would be nowhere.
    if (hadFocus) {
      focus();
    }
    field.destroy();
    box.remove();
    closed();
  };
  const field = make((how) => (how === 'escape' || !isPress) && end(how === 'escape'));
  Object.assign(shielded(box, 'div', { display: 'flex' }).appendChild(field.element).style, { maxWidth: 'none' });
  // In the same task as the press, or a phone opens no keyboard.
  field.focus();
  return { field, news, close: () => end(box.contains(focusedIn(box))) };
}
