import { focusedIn, shielded } from './element.ts';
import { isOfInputMethod } from './input-method.ts';
import { onLeave } from './leave.ts';
import { fadeIn, popup } from './popup.ts';

export interface SmallDialog {
  focus(): void;
  close(): void;
}

/**
 * A dialog with a title that asks for one thing. `host` has no `position`, and `style` is the place of the dialog, by
 * `fromRow`. It closes with Escape, and with a press or the focus outside of `host`, and calls `onClose` once, before it goes, so that
 * the focus is never nowhere. A press on one of `openers` is for its owner, who can close it then. `show` is for the end, when all its elements are there: it says what gets the focus.
 */
export function smallDialog(
  host: HTMLElement,
  style: Partial<CSSStyleDeclaration>,
  title: string,
  onClose: (hadFocus: boolean) => void,
  openers: readonly HTMLElement[] = [],
): { readonly dialog: HTMLElement; readonly id: string; close(): void; show(first: () => HTMLElement): SmallDialog } {
  // Of its own, because several charts can be in one page.
  const id = `candlespan-${Math.random().toString(36).slice(2)}`;
  // With the tabindex a press on its background leaves the focus inside. Safari gives it to no button that is clicked.
  const dialog = popup(
    host,
    { padding: '10px 14px 12px', zIndex: '2', ...style },
    { role: 'dialog', 'aria-labelledby': id, tabindex: '-1' },
  );
  shielded(
    dialog,
    'div',
    { display: 'block', flex: 'none', paddingBottom: '8px', fontWeight: '600', overflowWrap: 'anywhere' },
    { id },
  ).textContent = title;

  let isClosed = false;
  const end = (hadFocus: boolean) => {
    if (isClosed) {
      return;
    }
    isClosed = true;
    stay();
    removeEventListener('mousedown', press, true);
    onClose(hadFocus);
    dialog.remove();
  };
  // The press decides where the focus goes.
  const stay = onLeave([host, ...openers], () => end(false));
  const close = () => end(dialog.contains(focusedIn(dialog)));
  // Safari gives the focus to what is around a pressed button. For an opener that is outside, and no reason to close before its click.
  let isPress = false;
  const press = () => {
    isPress = true;
    setTimeout(() => (isPress = false));
  };
  addEventListener('mousedown', press, true);

  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isOfInputMethod(event)) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    close();
  });

  // With Tab. Open behind the focus it would cover the chart, and Escape would not reach it.
  dialog.addEventListener('focusout', ({ relatedTarget }) => {
    if (!isPress && relatedTarget && ![host, ...openers].some((each) => each.contains(relatedTarget as Node))) {
      end(false);
    }
  });

  return {
    dialog,
    id,
    close,
    show(first) {
      fadeIn(dialog);
      const focus = () => first().focus({ preventScroll: true });
      // By then the caller has the dialog, and can close it when the page hears of the focus.
      queueMicrotask(focus);
      return { focus, close };
    },
  };
}
