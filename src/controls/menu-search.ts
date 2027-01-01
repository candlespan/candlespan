import { hasTouch } from './button.ts';
import { focusedIn, setText, shielded } from './element.ts';
import { field } from './field.ts';
import { icon, MAGNIFIER } from './icons.ts';
import { isOfInputMethod } from './input-method.ts';
import type { MenuItem } from './menu.ts';
import { EDGE } from './popup.ts';

export interface MenuSearch {
  readonly label: string; // in the empty field, and its name
  readonly nothing: string; // when no item fits
}

export interface SearchField {
  /** What stands in it. */
  readonly words: string;
  /** What it left: says that there is nothing. `texts` when they are others now, as in another language. */
  show(count: number, texts: MenuSearch | undefined): void;
  hasFocus(): boolean;
  focus(): void;
}

/** So that "srednia" finds "Średnia". For Unicode an ł is no l with a mark, and the Turkish ı no i. */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ł', 'l').replaceAll('ı', 'i');

/**
 * The items that have each of the words in the label, the note, their hidden words or the heading of their group, which moves
 * to the first one left. The one with just this label comes first: "atr" is the ATR, and Enter picks it.
 */
export function matching(items: readonly MenuItem[], words: string): readonly MenuItem[] {
  const wanted = plain(words).split(/\s+/).filter(Boolean);
  if (!wanted.length) {
    return items;
  }
  let group: MenuItem | undefined; // its first item
  const left = items.flatMap((item) => {
    if (item.heading !== undefined || item.line) {
      group = item;
    }
    const text = plain([item.label, item.note, item.words, group?.heading].join(' '));
    return wanted.every((word) => text.includes(word)) ? [{ item, group }] : [];
  });
  const named = left.findIndex(({ item }) => plain(item.label) === wanted.join(' '));
  if (named > 0) {
    left.unshift(...left.splice(named, 1));
  }
  return left.map(({ item, group }, i) => {
    const first = left[i - 1]?.group === group ? undefined : group;
    return { ...item, heading: first?.heading, line: first?.line && i > 0 };
  });
}

/**
 * A text field in a popup, above the `list` that it is for. The arrows go on to the list, and what is typed there comes back.
 * `pick` is Enter: the first one that is left.
 */
export function searchIn(
  popup: HTMLElement,
  list: HTMLElement,
  texts: MenuSearch,
  on: { typed(): void; pick(): void },
): SearchField {
  const box = shielded(null, 'div', {
    display: 'block',
    flex: 'none',
    position: 'relative',
    marginBottom: `${EDGE}px`,
  });
  popup.prepend(box);
  // iOS zooms the page into a focused field with smaller letters.
  const fontSize = hasTouch() ? '16px' : '13px';
  const input = field(
    box,
    { fontSize, paddingLeft: '33px' },
    { 'aria-label': texts.label, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' },
  );
  const middle = {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    color: 'var(--candlespan-muted-foreground)',
    pointerEvents: 'none',
  };
  icon(box, MAGNIFIER, { ...middle, left: '10px' });
  // Not the attribute, whose color needs a style sheet.
  const hint = shielded(
    box,
    'span',
    { ...middle, left: '34px', fontSize, whiteSpace: 'nowrap' },
    { 'aria-hidden': 'true' },
  );
  hint.textContent = texts.label;
  // Always there: a live region that appears together with its text is not announced.
  const status = shielded(
    popup,
    'div',
    { display: 'block', flex: 'none', padding: '0 10px', color: 'var(--candlespan-muted-foreground)' },
    { role: 'status' },
  );

  input.addEventListener('input', () => {
    hint.style.display = input.value ? 'none' : 'block';
    on.typed();
    list.scrollTop = 0;
  });
  input.addEventListener('keydown', (event) => {
    const { key, repeat } = event;
    const isComposed = isOfInputMethod(event);
    // Those of the list, which closes with Escape and Tab.
    if (!isComposed && ['ArrowDown', 'ArrowUp', 'Escape', 'Tab'].includes(key)) {
      return;
    }
    // A letter is none for the list, the chart or the page.
    event.stopPropagation();
    if (key !== 'Enter' || isComposed) {
      return;
    }
    // The form around the chart must not be sent.
    event.preventDefault();
    // The key that opened the menu may still be down.
    if (!repeat) {
      on.pick();
    }
  });
  list.addEventListener('keydown', (event) => {
    if (!/^(\S|Backspace)$/u.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    event.stopPropagation();
    // The browser writes the letter into what has the focus by then.
    input.focus({ preventScroll: true });
  });

  return {
    get words() {
      return input.value;
    },
    show(count, now = texts) {
      texts = now;
      input.setAttribute('aria-label', now.label);
      setText(hint, now.label);
      setText(status, count ? '' : now.nothing);
      status.style.padding = count ? '0' : '6px 10px';
    },
    hasFocus: () => focusedIn(input) === input,
    focus: () => input.focus({ preventScroll: true }),
  };
}
