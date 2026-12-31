import { iconButton, nameButton } from '../../controls/button.ts';
import { focusedIn, setText, shielded } from '../../controls/element.ts';
import { CROSS, LEFT } from '../../controls/icons.ts';
import { isOfInputMethod } from '../../controls/input-method.ts';
import { createPressGuard } from '../../controls/meant.ts';
import { createModal } from '../../controls/modal.ts';
import { markOpen } from '../../controls/open-mark.ts';
import { spokenText } from '../../controls/spoken.ts';
import type { ModuleChart } from '../../module-types.ts';
import { COVERED } from '../../page-life.ts';
import { createPieces, type Piece } from './pieces.ts';

const WIDTH = 420;

/** What the dialog shows now. */
export interface Scene {
  /** Another one for each step, so that nothing typed in one stands in the next. */
  readonly view: string;
  readonly title: string;
  /** Leads one step back. Missing: this is the first one. */
  readonly back?: (() => void) | undefined;
  /** It asks for a yes: a press that began before the question was another one is none. */
  readonly asks?: boolean | undefined;
  readonly pieces: readonly Piece[];
}

export interface SetsDialog {
  readonly isOpen: boolean;
  /** `giveBack`: the focus, once it is closed. */
  open(giveBack: () => void): void;
  close(): void;
  /** Something of the scene is another one. `focus`: what gets the focus, for another step. */
  refresh(focus?: string): void;
  valueOf(field: string): string;
  /** Said once by a screen reader. */
  say(text: string): void;
  leave(): void;
}

/** One dialog for all steps. `scene` is asked with every `refresh` while it is open. */
export function setsDialog(chart: ModuleChart, scene: () => Scene, toggled: (isOpen: boolean) => void): SetsDialog {
  const { text } = chart;
  const { dialog, shade, card, layOut: place } = createModal();
  const guard = createPressGuard();
  // What is long scrolls in it, and the title and "Close" stay.
  card.style.overflow = 'hidden';
  const head = shielded(card, 'div', {
    display: 'flex',
    alignItems: 'flex-start',
    flex: 'none',
    gap: '6px',
    paddingRight: '36px',
  });
  const back = iconButton(head, LEFT, '', 24);
  back.style.margin = '-1px 0 0 -6px';
  const title = shielded(
    head,
    'div',
    { display: 'block', minWidth: '0', fontSize: '16px', fontWeight: '600', outline: 'none', overflowWrap: 'anywhere' },
    { role: 'heading', 'aria-level': '2', tabindex: '-1' },
  );
  const pieces = createPieces(guard.meant);
  const news = spokenText(card, { role: 'status' });
  card.append(pieces.element);
  // At the end for the Tab key, which should begin with the sets.
  const cross = iconButton(card, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: '14px', right: '14px' });

  let isOpen = false;
  let hasLeft = false;
  let shown: Scene | undefined;
  let giveBack = () => {};

  const view = window.visualViewport;
  const layOut = () => place(WIDTH);
  // Such as the page that goes to another tab of its own. Nobody could see and close it, and the page would take no input.
  const watchSize = new ResizeObserver(() => dialog.getClientRects().length || end());
  const end = () => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    watchSize.disconnect();
    for (const type of ['resize', 'scroll']) {
      view?.removeEventListener(type, layOut);
    }
    dialog.close();
    dialog.style.display = 'none';
    if (!hasLeft) {
      giveBack();
    }
    toggled(false);
  };
  const refresh = (focus?: string) => {
    if (!isOpen) {
      return;
    }
    const before = shown?.view;
    shown = scene();
    setText(title, shown.title);
    dialog.setAttribute('aria-label', shown.title);
    nameButton(cross, text('Close'));
    nameButton(back, text('Back'));
    back.style.display = shown.back ? 'flex' : 'none';
    const isNew = pieces.show(shown.view, shown.pieces);
    const isOther = before !== shown.view;
    // Something else stands where the finger has just been.
    if (before !== undefined && (isOther || (isNew && shown.asks))) {
      guard.opened(false);
    }
    if (focus !== undefined) {
      pieces.focus(focus);
    } else if (isOther || !card.contains(focusedIn(card))) {
      title.focus({ preventScroll: true });
    }
  };
  const goBack = () => (shown?.back ? shown.back() : end());

  const press = (element: HTMLElement, run: () => void) =>
    element.addEventListener('click', (event) => guard.meant(event) && run());
  press(shade, end);
  press(cross, end);
  press(back, goBack);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isOfInputMethod(event) || event.defaultPrevented) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    goBack();
  });
  // The Back of Android, for example.
  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) {
      return;
    }
    event.preventDefault();
    goBack();
  });
  // The browser has closed it by itself.
  dialog.addEventListener('close', ({ target }) => target === dialog && !dialog.open && end());
  chart.addElement('over', dialog);

  return {
    get isOpen() {
      return isOpen;
    },
    open(back) {
      if (isOpen || hasLeft) {
        return;
      }
      giveBack = back;
      // Or the release after it would move something to a price that nobody sees any more.
      window.dispatchEvent(new Event(COVERED));
      isOpen = true;
      shown = undefined;
      layOut();
      markOpen(dialog);
      if (dialog.isConnected) {
        dialog.showModal();
      }
      if (!dialog.getClientRects().length) {
        chart.reportError(new Error('indicators: the list of the sets cannot open, because the chart is hidden'));
        return end();
      }
      for (const type of ['resize', 'scroll']) {
        view?.addEventListener(type, layOut);
      }
      watchSize.observe(dialog);
      guard.opened(false);
      toggled(true);
      refresh();
    },
    close: end,
    refresh,
    valueOf: pieces.valueOf,
    say: (said) => setText(news, said),
    leave() {
      hasLeft = true;
      end();
    },
  };
}
