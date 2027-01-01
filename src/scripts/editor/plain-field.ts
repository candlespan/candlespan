import { hasTouch } from '../../controls/button.ts';
import { shielded } from '../../controls/element.ts';
import { letterOf } from '../../controls/letter.ts';
import type { TextPane, TextPaneEvents } from './text-pane.ts';

/** As Monaco has them, so that only colors change when that takes its place. On a phone 16 px keep iOS from zooming in. */
const LINE_HEIGHT = 20;

const TOP = 8;

/** A text field without help. It is there at once, stays on a phone and wherever Monaco does not start. */
export function plainField(
  host: HTMLElement,
  { changed, save }: Pick<TextPaneEvents, 'changed' | 'save'>,
): TextPane & { readonly element: HTMLElement; readonly field: HTMLTextAreaElement } {
  const font = `${hasTouch() ? 16 : 13}px/${LINE_HEIGHT}px ui-monospace, Menlo, Consolas, monospace`;
  const box = shielded(host, 'div', {
    display: 'flex',
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  });
  // A screen reader says the line of a problem with its words.
  const beside = shielded(
    box,
    'div',
    { display: 'block', position: 'absolute', top: `${TOP}px`, left: '0', right: '0', pointerEvents: 'none' },
    { 'aria-hidden': 'true' },
  );
  const bands = shielded(beside, 'div', { display: 'block' });
  const numbers = shielded(beside, 'div', {
    display: 'block',
    width: '4ch',
    textAlign: 'right',
    whiteSpace: 'pre',
    color: 'var(--candlespan-muted-foreground)',
    font,
  });
  const element = shielded(
    box,
    'textarea',
    {
      display: 'block',
      position: 'relative',
      flex: '1',
      minWidth: '0',
      height: '100%',
      marginLeft: '4ch',
      padding: `${TOP}px 12px`,
      border: '0',
      outline: 'none',
      resize: 'none',
      whiteSpace: 'pre',
      overflow: 'auto',
      tabSize: '2',
      cursor: 'text',
      background: 'transparent',
      font,
    },
    // Help of this kind would bend the quotes.
    { spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', wrap: 'off' },
  );
  let textId = -1;
  let count = 0;
  const number = () => {
    const now = element.value.split('\n').length;
    if (now !== count) {
      numbers.textContent = Array.from({ length: (count = now) }, (_, line) => line + 1).join('\n');
    }
  };
  const tell = () => {
    number();
    changed(textId, element.value);
  };
  element.addEventListener('input', tell);
  element.addEventListener('scroll', () => (beside.style.transform = `translateY(${-element.scrollTop}px)`));
  element.addEventListener('beforeinput', (event) => {
    if (event.inputType !== 'insertLineBreak') {
      return;
    }
    const before = element.value.slice(0, element.selectionStart);
    const [indent] = /^[ \t]*/.exec(before.slice(before.lastIndexOf('\n') + 1))!;
    // A phone has no Tab.
    if (document.execCommand('insertText', false, `\n${indent}${/[({[]\s*$/.test(before) ? '  ' : ''}`)) {
      event.preventDefault();
    }
  });
  element.addEventListener('keydown', (event) => {
    if (letterOf(event) !== 's' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      save(textId, element.value);
    }
  });
  /** Takes the place of what is selected. This is the one way to write into the field that its undo knows of. */
  const write = (text: string) => {
    if (document.execCommand('insertText', false, text)) {
      return;
    }
    element.setRangeText(text, element.selectionStart, element.selectionEnd, 'end');
    tell();
  };
  return {
    element: box,
    field: element,
    show(source) {
      textId = source.textId;
      element.value = source.text;
      element.setAttribute('aria-label', source.label);
      element.setSelectionRange(source.cursor, source.cursor);
      element.scrollTop = 0;
      number();
    },
    mark(marks) {
      bands.replaceChildren();
      for (const line of new Set(marks.map((each) => each.line))) {
        shielded(bands, 'div', {
          display: 'block',
          position: 'absolute',
          top: `${(line - 1) * LINE_HEIGHT}px`,
          left: '0',
          right: '0',
          height: `${LINE_HEIGHT}px`,
          background: 'var(--candlespan-destructive)',
          opacity: '0.2',
        });
      }
    },
    goTo(line, column) {
      const lines = element.value.split('\n');
      const start = lines.slice(0, line - 1).reduce((sum, each) => sum + each.length + 1, 0);
      element.focus({ preventScroll: true });
      // The whole line, for nothing else shows which one is meant.
      element.setSelectionRange(start + (column === null ? 0 : column - 1), start + (lines[line - 1]?.length ?? 0));
      element.scrollTop = Math.max(0, (line - 1) * LINE_HEIGHT - element.clientHeight / 2);
    },
    insert(text, also) {
      element.focus({ preventScroll: true });
      const { selectionStart: start, selectionEnd: end } = element;
      if (also) {
        element.setSelectionRange(also.at, also.at);
        write(also.text);
      }
      const shift = also && also.at <= start ? also.text.length : 0;
      element.setSelectionRange(start + shift, end + shift);
      write(text);
    },
    focus: () => element.focus({ preventScroll: true }),
    color() {},
    close: () => box.remove(),
  };
}
