import { shielded } from '../../controls/element.ts';

/** A text of a script, only to look at: a text field would seem to take what is typed. */
export function codeView(parent: HTMLElement): HTMLElement {
  const view = shielded(
    parent,
    'pre',
    {
      display: 'block',
      flex: '1 1 160px',
      minHeight: '120px',
      overflow: 'auto',
      margin: '0',
      padding: '8px 10px',
      whiteSpace: 'pre',
      tabSize: '2',
      border: '1px solid var(--candlespan-border)',
      borderRadius: '8px',
      userSelect: 'text',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: '12px',
      lineHeight: '18px',
    },
    // It scrolls, so it has to be reached with the keyboard too.
    { tabindex: '0', role: 'region' },
  );
  markFocus(view);
  return view;
}

/** Draws the line of `markItem` while the keyboard is there, and leaves the fill alone, which says what is picked. */
export function markFocus(part: HTMLElement): void {
  part.addEventListener('focus', () => {
    if (part.matches(':focus-visible')) {
      part.style.outline = '1px solid var(--candlespan-ring)';
    }
  });
  part.addEventListener('blur', () => (part.style.outline = 'none'));
}

/** What a row of a list looks like whose text stands in the view. */
export function markPicked(part: HTMLElement, isPicked: boolean): void {
  part.setAttribute('aria-current', String(isPicked));
  part.style.background = isPicked ? 'var(--candlespan-accent)' : 'transparent';
}
