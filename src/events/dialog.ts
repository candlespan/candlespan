import { button, iconButton, nameButton } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS, LEFT } from '../controls/icons.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { createPressGuard } from '../controls/meant.ts';
import { createModal } from '../controls/modal.ts';
import { markOpen } from '../controls/open-mark.ts';
import { beforeOpen } from '../controls/surface.ts';
import type { ModuleChart } from '../module-types.ts';
import { COVERED } from '../page-life.ts';
import { detailView } from './detail-view.ts';
import { entriesOf, type Entry } from './entries.ts';
import { kindSwitches } from './kind-switches.ts';
import { listView } from './list-view.ts';
import type { AnyOptions } from './options.ts';
import type { Scene } from './scene.ts';
import { countTitle, titleOf } from './words.ts';

const WIDTH = 420;

export interface EventsDialogParts {
  readonly chart: ModuleChart;
  scene(): Scene;
  /** Of the page, for one event. */
  popup(): AnyOptions['popup'];
  hide(kinds: readonly string[]): void;
  retry(): void;
  /** A trader has chosen one in the list. */
  pick(id: string): void;
  /** It is open now, or is not any more. */
  toggled(): void;
}

export interface EventsDialog {
  readonly isOpen: boolean;
  /** Those of the list. Null: all that are in sight. */
  readonly group: readonly string[] | null;
  /** The list, or only these. `at`: the button that was pressed. */
  openList(ids?: readonly string[], at?: HTMLElement): void;
  /** From the list "Back" goes there again. */
  openEvent(id: string): void;
  close(): void;
  /** Something of the scene is another one. */
  refresh(): void;
  /** The module leaves. */
  leave(): void;
}

/** One dialog for the list, for those of one sign and for a single event. */
export function eventsDialog({ chart, scene, popup, hide, retry, pick, toggled }: EventsDialogParts): EventsDialog {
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
  const switches = kindSwitches(hide);
  const state = shielded(null, 'div', { display: 'none', alignItems: 'center', flex: 'none', gap: '8px' });
  // Always there: a live region that appears together with its text is not announced.
  const status = shielded(state, 'div', { display: 'block', flex: '1' }, { role: 'status' });
  const again = button(state);
  const list = listView(guard.meant, pick);
  const detail = detailView(chart, () => end());
  card.append(switches.element, state, list.element, detail.element);
  // At the end for the Tab key, which should begin with what there is to read.
  const cross = iconButton(card, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: '14px', right: '14px' });

  let isOpen = false;
  let hasLeft = false;
  /** Null: all that are in sight. */
  let group: ReadonlySet<string> | null = null;
  let shown: string | null = null;
  /** The list is behind the event. */
  let isFromList = false;
  let isGone = false;
  let giveBack = () => {};

  const draw = () => {
    const now = scene();
    const { index, words, looks, feed, symbol } = now;
    const { text } = words;
    let placed = shown === null ? undefined : index.all.find(({ event }) => event.id === shown);
    if (shown !== null && !placed) {
      // Corrected ones keep their id. This one is not there any more, or its kind is hidden.
      shown = null;
      isGone = true;
    }
    let members = group && index.all.filter(({ event }) => group!.has(event.id));
    if (members && !members.length) {
      members = group = null;
    }
    const entries: readonly Entry[] = members
      ? members.map((each) => ({ placed: each, section: 'view' }))
      : entriesOf(index, now.bars, now.now);

    const name = placed
      ? (looks.words(placed.event) ?? titleOf(placed.event, words))
      : members
        ? countTitle(
            { total: members.length, kinds: [...new Set(members.map(({ event }) => event.kind))] },
            words,
            looks,
          )
        : text('Events');
    setText(title, name);
    dialog.setAttribute('aria-label', `${name}, ${symbol}`);
    nameButton(cross, text('Close'));
    nameButton(back, text('Back'));
    back.style.display = placed && isFromList ? 'flex' : 'none';
    switches.show(placed || members ? null : now);

    const problem =
      feed.state === 'failed'
        ? text('Events unavailable')
        : feed.isLost
          ? text('New events do not arrive')
          : feed.isWithoutComing
            ? text('Upcoming events unavailable')
            : null;
    const said =
      problem ?? (feed.state === 'waiting' ? text('Loading events') : isGone ? text('This event is gone') : '');
    setText(status, said);
    setText(again, text('Retry'));
    const hadFocus = focusedIn(again) === again;
    again.style.display = problem ? 'flex' : 'none';
    if (hadFocus && !problem) {
      title.focus({ preventScroll: true });
    }
    state.style.display = said ? 'flex' : 'none';

    list.element.style.display = placed ? 'none' : 'flex';
    detail.element.style.display = placed ? 'block' : 'none';
    detail.speak();
    if (placed) {
      return detail.show(placed, now, popup());
    }
    detail.clear();
    list.show(entries, members !== null, now);
  };
  const refresh = () => {
    if (!isOpen) {
      return;
    }
    const before = shown;
    draw();
    if (!isOpen) {
      return;
    }
    if (before !== shown || !card.contains(focusedIn(card))) {
      title.focus({ preventScroll: true });
    }
  };

  const view = window.visualViewport;
  const layOut = () => place(WIDTH);
  // Such as the page that goes to another tab of its own. Nobody could see and close it, and the page would take no input.
  const watchSize = new ResizeObserver(() => dialog.getClientRects().length || end());
  const end = () => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    shown = null;
    group = null;
    detail.clear();
    watchSize.disconnect();
    for (const type of ['resize', 'scroll']) {
      view?.removeEventListener(type, layOut);
    }
    dialog.close();
    dialog.style.display = 'none';
    if (!hasLeft) {
      giveBack();
    }
    toggled();
  };
  const begin = (at?: HTMLElement) => {
    isGone = false;
    list.reset();
    if (!isOpen) {
      giveBack = beforeOpen(chart, at);
      // Or the release after it would move something to a price that nobody sees any more.
      window.dispatchEvent(new Event(COVERED));
      if (hasLeft) {
        return;
      }
      isOpen = true;
      layOut();
      markOpen(dialog);
      if (dialog.isConnected) {
        dialog.showModal();
      }
      if (!dialog.getClientRects().length) {
        chart.reportError(new Error('events: the list cannot open, because the chart is hidden'));
        return end();
      }
      for (const type of ['resize', 'scroll']) {
        view?.addEventListener(type, layOut);
      }
      watchSize.observe(dialog);
      // A second tap was for the sign or the button.
      guard.opened(false);
      toggled();
    }
    draw();
    // What the page shows can have closed it.
    if (isOpen) {
      title.focus({ preventScroll: true });
    }
  };

  const press = (element: HTMLElement, run: () => void) =>
    element.addEventListener('click', (event) => guard.meant(event) && run());
  press(shade, end);
  press(cross, end);
  press(again, retry);
  press(back, () => {
    const id = shown!;
    shown = null;
    draw();
    if (!list.focus(id)) {
      title.focus({ preventScroll: true });
    }
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isOfInputMethod(event) || event.defaultPrevented) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    end();
  });
  // The Back of Android, for example.
  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) {
      return;
    }
    event.preventDefault();
    end();
  });
  // The browser has closed it by itself.
  dialog.addEventListener('close', ({ target }) => target === dialog && !dialog.open && end());
  chart.addElement('over', dialog);

  return {
    get isOpen() {
      return isOpen;
    },
    get group() {
      return group && [...group];
    },
    openList(ids, at) {
      shown = null;
      group = ids ? new Set(ids) : null;
      begin(at);
    },
    openEvent(id) {
      isFromList = isOpen && shown === null;
      shown = id;
      if (!isOpen) {
        return begin();
      }
      isGone = false;
      draw();
      if (isOpen) {
        title.focus({ preventScroll: true });
      }
    },
    close: end,
    refresh,
    leave() {
      hasLeft = true;
      end();
    },
  };
}
