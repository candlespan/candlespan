import { button, hasTouch, iconButton, nameButton } from '../controls/button.ts';
import { contentBox, type ContentBox } from '../controls/content.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS, LEFT } from '../controls/icons.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { createPressGuard } from '../controls/meant.ts';
import { createModal } from '../controls/modal.ts';
import { markOpen } from '../controls/open-mark.ts';
import { beforeOpen } from '../controls/surface.ts';
import { toggle } from '../controls/toggle.ts';
import type { ModuleChart } from '../module-types.ts';
import { COVERED } from '../page-life.ts';
import { symbolName, tickOf, type Board } from './board.ts';
import { sameAlert } from './changes.ts';
import { formView, type Draft } from './form-view.ts';
import { listView } from './list-view.ts';
import type { AlertActions } from './menu.ts';
import type { Notify } from './notify.ts';
import { texts } from './texts.ts';
import type { Alert, AlertFields, AlertForm } from './types.ts';
import { coverageText } from './words.ts';

const WIDTH = 440;

export interface DialogParts {
  readonly chart: ModuleChart;
  board(): Board;
  readonly notify: Pick<Notify, 'sound' | 'browser' | 'hasBrowser' | 'setSound' | 'setBrowser'>;
  readonly actions: Pick<AlertActions, 'pause' | 'remove'>;
  /** Why the last pause or removal was not done. */
  problem(): string | null;
  save(draft: Draft, fields: AlertFields): Promise<Alert>;
  undo(): void;
  retry(): void;
  /** Of the page, in the place of ours. */
  form(): ((place: AlertForm) => void | (() => void)) | undefined;
  /** It is open now, or is not any more. */
  toggled(): void;
}

export interface AlertsDialog {
  readonly isOpen: boolean;
  openList(at?: HTMLElement): void;
  /** From the list "Back" goes there again. */
  openForm(draft: Draft): void;
  close(): void;
  /** Something of the board is another one. */
  refresh(): void;
  leave(): void;
}

/** One dialog for the list and for the form of one alert. */
export function alertsDialog(parts: DialogParts): AlertsDialog {
  const { chart, board, notify, actions, problem, save, undo, retry, form, toggled } = parts;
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

  const page = shielded(card, 'div', {
    display: 'flex',
    flexDirection: 'column',
    flex: '0 1 auto',
    minHeight: '0',
    gap: '12px',
  });
  const coverage = shielded(page, 'div', {
    display: 'none',
    flex: 'none',
    color: 'var(--candlespan-muted-foreground)',
    fontSize: '12px',
    lineHeight: '16px',
  });
  const state = shielded(page, 'div', { display: 'flex', alignItems: 'center', flex: 'none', gap: '8px' });
  // Always there: a live region that appears together with its text is not announced.
  const status = shielded(state, 'div', { display: 'block', flex: '1' }, { role: 'status' });
  const again = button(state);
  const list = listView(guard.meant, {
    ...actions,
    edit: (item) => openForm({ item, symbolId: item.symbolId, fields: item }),
  });
  const switches = shielded(
    null,
    'div',
    { display: 'grid', flex: 'none', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '0 24px' },
    { role: 'group' },
  );
  const foot = shielded(null, 'div', { display: 'flex', flex: 'none', gap: '8px' });
  page.append(list.element, switches, foot);
  const switchOf = (changed: (isOn: boolean) => void) => {
    const row = shielded(switches, 'label', {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      minHeight: hasTouch() ? '44px' : '32px',
      cursor: 'pointer',
    });
    const name = shielded(row, 'span', { display: 'block', minWidth: '0', overflowWrap: 'anywhere' });
    const own = toggle(row, {}, () => changed(own.isOn));
    return { row, name, own };
  };
  const sound = switchOf(notify.setSound);
  const browser = switchOf(notify.setBrowser);
  const add = button(foot, {}, { main: true, fill: 'primary', color: 'primary-foreground' });
  const takeBack = button(foot);
  if (hasTouch()) {
    for (const each of [add, takeBack, again]) {
      each.style.minHeight = '44px';
    }
  }

  const done = () => {
    const id = draft?.item?.id;
    if (!isFromList) {
      return end();
    }
    leaveForm();
    draw();
    if (!id || !list.focus(id)) {
      title.focus({ preventScroll: true });
    }
  };
  const saveOurs = (draft: Draft, fields: AlertFields) =>
    save(draft, fields).catch((cause: unknown) => {
      if (!(cause instanceof TypeError)) {
        throw cause;
      }
      // That sentence is for whoever writes the page.
      chart.reportError(cause);
      throw new Error(texts.notSaved);
    });
  const ours = formView({ guard, save: saveOurs, done });
  card.append(ours.element);
  let theirs: ContentBox | null = null;
  // At the end for the Tab key, which should begin with what there is to read.
  const cross = iconButton(card, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: '14px', right: '14px' });

  let isOpen = false;
  let hasLeft = false;
  /** What is in the form. Null: the list is shown. */
  let draft: Draft | null = null;
  let isFromList = false;
  let isTheirs = false;
  let giveBack = () => {};

  function leaveForm(): void {
    draft = null;
    isTheirs = false;
    ours.clear();
    theirs?.clear();
  }
  /** Somebody else has changed it, or the chart shows another symbol: what stands in the form is about nothing any more. */
  const isGone = (now: Board) => {
    if (!draft) {
      return false;
    }
    const { item, symbolId } = draft;
    if (now.symbol?.id !== symbolId || now.now.status === 'off') {
      return true;
    }
    return !!item && !now.now.pending.includes(item.id) && !now.now.all.some((each) => sameAlert(each, item));
  };

  const draw = () => {
    const now = board();
    const { words, symbol, canWrite, isHere, available } = now;
    const { text } = words;
    const { status: is, canUndo, all } = now.now;
    const name = !draft ? text('Alerts') : draft.item ? text('Edit alert') : text('New alert');
    setText(title, name);
    dialog.setAttribute('aria-label', draft ? `${name}, ${symbolName(draft.symbolId, now)}` : name);
    nameButton(cross, text('Close'));
    nameButton(back, text('Back'));
    back.style.display = draft && isFromList ? 'flex' : 'none';
    page.style.display = draft ? 'none' : 'flex';
    ours.element.style.display = draft && !isTheirs ? 'flex' : 'none';
    if (theirs) {
      theirs.element.style.display = isTheirs ? 'block' : 'none';
    }
    if (draft) {
      return void (isTheirs || ours.refresh(now));
    }

    setText(coverage, isHere ? coverageText(words) : '');
    coverage.style.display = isHere ? 'block' : 'none';
    const said =
      problem() ??
      (is === 'failed'
        ? text('Alerts unavailable')
        : is === 'loading'
          ? text('Loading alerts')
          : is === 'off'
            ? text('Sign in to see your alerts')
            : '');
    setText(status, said);
    setText(again, text('Retry'));
    again.style.display = is === 'failed' ? 'flex' : 'none';
    state.style.display = said ? 'flex' : 'none';
    list.show(now);
    switches.setAttribute('aria-label', text('When an alert fires'));
    setText(sound.name, text('Sound'));
    setText(browser.name, text('Browser notifications'));
    if (sound.own.isOn !== notify.sound) {
      sound.own.isOn = notify.sound;
    }
    if (browser.own.isOn !== notify.browser) {
      browser.own.isOn = notify.browser;
    }
    browser.row.style.display = notify.hasBrowser ? 'flex' : 'none';
    switches.style.display = is === 'off' ? 'none' : 'grid';
    setText(add, text('New alert'));
    add.style.display = canWrite && symbol && available.length ? 'flex' : 'none';
    setText(takeBack, text('Undo'));
    takeBack.style.display = canUndo && all ? 'flex' : 'none';
  };
  const refresh = () => {
    if (!isOpen) {
      return;
    }
    const had = card.contains(focusedIn(card));
    if (isGone(board())) {
      if (!isFromList) {
        return end();
      }
      leaveForm();
    }
    draw();
    // What had the focus can be gone, or hidden.
    const now = focusedIn(card) as HTMLElement | null;
    if (had && (!now || !card.contains(now) || !now.getClientRects().length)) {
      title.focus({ preventScroll: true });
    }
  };

  const view = window.visualViewport;
  const layOut = () => place(WIDTH);
  // Such as the page that goes to another tab of its own. Nobody could see and close it, and the page would take no input.
  const watchSize = new ResizeObserver(() => dialog.getClientRects().length || end());
  function end(): void {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    leaveForm();
    list.clear();
    for (const each of [title, status]) {
      setText(each, '');
    }
    dialog.removeAttribute('aria-label');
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
  }
  const begin = (at?: HTMLElement) => {
    if (isOpen) {
      return true;
    }
    giveBack = beforeOpen(chart, at);
    // Or the release after it would move something to a price that nobody sees any more.
    window.dispatchEvent(new Event(COVERED));
    if (hasLeft) {
      return false;
    }
    isOpen = true;
    layOut();
    markOpen(dialog);
    if (dialog.isConnected) {
      dialog.showModal();
    }
    if (!dialog.getClientRects().length) {
      chart.reportError(new Error('alerts: the list cannot open, because the chart is hidden'));
      end();
      return false;
    }
    for (const type of ['resize', 'scroll']) {
      view?.addEventListener(type, layOut);
    }
    watchSize.observe(dialog);
    // A second tap was for the bell or the button.
    guard.opened(false);
    toggled();
    return true;
  };
  const fillTheirs = (fill: NonNullable<ReturnType<typeof form>>, own: Draft) => {
    if (!theirs) {
      theirs = contentBox(chart, end);
      card.insertBefore(theirs.element, cross);
    }
    isTheirs = true;
    draw();
    theirs.fill((element, { signal }) =>
      fill({
        element,
        signal,
        item: own.item,
        symbolId: own.symbolId,
        fields: own.fields,
        tickSize: tickOf(own.item ?? own, board())!,
        save: async (fields) => {
          // It can be another person by now.
          if (signal.aborted) {
            throw new Error(texts.formClosed);
          }
          return save(own, fields);
        },
        close: () => void (signal.aborted || done()),
      }),
    );
  };
  function openForm(next: Draft): void {
    const wasOpen = isOpen;
    if (!begin()) {
      return;
    }
    leaveForm();
    isFromList = wasOpen;
    draft = next;
    const own = form();
    if (own) {
      return fillTheirs(own, next);
    }
    ours.begin(next, board());
    draw();
    ours.focus();
  }

  const press = (element: HTMLElement, run: () => void) =>
    element.addEventListener('click', (event) => guard.meant(event) && run());
  press(shade, end);
  press(cross, end);
  press(again, retry);
  press(back, done);
  press(takeBack, undo);
  press(add, () => {
    const { symbol, last, available } = board();
    if (symbol) {
      openForm({
        item: null,
        symbolId: symbol.id,
        fields: {
          rule: { kind: 'price', price: last ?? 0, when: available[0]! },
          text: '',
          paused: false,
          channels: [],
        },
      });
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
    if (draft) {
      done();
    } else {
      end();
    }
  });
  // The browser has closed it by itself.
  dialog.addEventListener('close', ({ target }) => target === dialog && !dialog.open && end());
  chart.addElement('over', dialog);

  return {
    get isOpen() {
      return isOpen;
    },
    openList(at) {
      if (!begin(at)) {
        return;
      }
      leaveForm();
      draw();
      title.focus({ preventScroll: true });
    },
    openForm,
    close: end,
    refresh,
    leave() {
      hasLeft = true;
      end();
    },
  };
}
