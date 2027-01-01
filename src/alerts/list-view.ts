import { button, hasTouch, iconButton } from '../controls/button.ts';
import { focusedIn, shielded } from '../controls/element.ts';
import { BIN } from '../controls/icons.ts';
import { itemStyle, markItem } from '../controls/popup.ts';
import { setState } from '../controls/state.ts';
import { ownValue } from '../json.ts';
import { sectionsOf, symbolName, tickOf, type Board, type Section } from './board.ts';
import { PAUSE, PLAY } from './icons.ts';
import type { AlertActions } from './menu.ts';
import type { Alert } from './types.ts';
import { crossingText, firedText, priceText, reasonText } from './words.ts';

const MUTED = 'var(--candlespan-muted-foreground)';

export interface ListView {
  readonly element: HTMLElement;
  show(board: Board): void;
  /** Nothing of an account stays in the page behind a closed dialog. */
  clear(): void;
  /** To the row of this one. False: it is gone. */
  focus(id: string): boolean;
}

/** All alerts of the account. `meant`: of the press guard of the dialog. */
export function listView(
  meant: (event: MouseEvent) => boolean,
  { edit, pause, remove }: Required<AlertActions>,
): ListView {
  const element = shielded(null, 'div', {
    display: 'block',
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    margin: '0 -10px',
  });
  /** With one press more it is deleted for good. */
  let confirming: string | null = null;
  let written = '';
  let last: Board;
  const keep = (part: HTMLElement, id: string, name: string) => part.setAttribute('data-focus', `${id} ${name}`);
  const found = (key: string) =>
    [...element.querySelectorAll<HTMLElement>('[data-focus]')].find((each) => each.getAttribute('data-focus') === key);
  /** The same button of the next alert that is still there, or of the one before. `keys`: all that there were. */
  const besides = (key: string, keys: readonly string[]) => {
    const [at, name] = [keys.indexOf(key), key.slice(key.lastIndexOf(' '))];
    const near = [...keys.slice(at), ...keys.slice(0, at).reverse()].find((each) => each.endsWith(name) && found(each));
    return near === undefined ? undefined : found(near);
  };
  /** Scrolls the list as far as it has to, and never the page. */
  const scrollTo = (part: HTMLElement) => {
    const [around, own] = [element.getBoundingClientRect(), part.getBoundingClientRect()];
    element.scrollTop += Math.min(0, own.top - around.top) + Math.max(0, own.bottom - around.bottom);
  };

  const press = (part: HTMLElement, run: () => void) =>
    part.addEventListener('click', (event) => meant(event) && run());

  const rowOf = (parent: HTMLElement, alert: Alert, board: Board) => {
    const { words, canWrite, channels, now } = board;
    const { text } = words;
    const { id, rule, fired } = alert;
    const tickSize = tickOf(alert, board);
    const title = `${symbolName(alert.symbolId, board)} ${priceText(rule.price, tickSize, words)}`;
    const isSaving = now.pending.includes(id);
    const canChange = canWrite && !isSaving;
    const notes = [
      crossingText(rule.when, words),
      isSaving ? text('Saving') : reasonText(board.reasonOf(alert), words),
      fired && firedText(fired, tickSize, words),
      ...alert.channels.map((each) => String(ownValue(channels, each) ?? each)),
      alert.text || null,
    ].filter((each): each is string => !!each);
    const item = shielded(
      parent,
      'div',
      { display: 'flex', alignItems: 'center', gap: '2px', paddingRight: '6px' },
      { role: 'listitem' },
    );
    // A price can only be changed on the chart that shows it.
    const canEdit = canChange && !fired && board.symbol?.id === alert.symbolId;
    const main: HTMLElement = shielded(
      item,
      canEdit ? 'button' : 'div',
      {
        ...itemStyle(),
        flex: '1',
        minWidth: '0',
        flexDirection: 'column',
        alignItems: 'stretch',
        ...(!canEdit && { cursor: 'default' }),
      },
      canEdit ? { type: 'button', 'aria-label': [text('Edit'), title, ...notes].join(', ') } : {},
    );
    shielded(main, 'span', { display: 'block', fontVariantNumeric: 'tabular-nums' }).textContent = title;
    shielded(main, 'span', { display: 'block', color: MUTED, fontSize: '12px', lineHeight: '16px' }).textContent =
      notes.join(' · ');
    if (canEdit) {
      keep(main, id, 'edit');
      press(main, () => edit(alert));
      for (const [type, mark] of [
        ['pointerenter', 'hovered'],
        ['pointerleave', 'none'],
      ] as const) {
        main.addEventListener(
          type,
          ({ pointerType }) => pointerType !== 'touch' && focusedIn(main) !== main && markItem(main, mark),
        );
      }
      main.addEventListener('focus', () => main.matches(':focus-visible') && markItem(main, 'next'));
      main.addEventListener('blur', () => markItem(main, 'none'));
    }
    if (!canWrite) {
      return;
    }
    // While it is saved they stay, and so does the focus.
    const act = (part: HTMLElement, run: () => void) => {
      setState(part, 'aria-disabled', isSaving);
      press(part, () => isSaving || run());
    };
    const side = hasTouch() ? { width: '44px', height: '44px' } : {};
    if (!fired) {
      const own = iconButton(
        item,
        alert.paused ? PLAY : PAUSE,
        `${alert.paused ? text('Resume') : text('Pause')}: ${title}`,
        24,
      );
      Object.assign(own.style, side);
      keep(own, id, 'pause');
      act(own, () => pause(alert, !alert.paused));
    }
    // A record of what has happened cannot be brought back, and all others can.
    if (fired && confirming === id) {
      const sure = button(item);
      sure.textContent = text('Delete');
      sure.style.color = 'var(--candlespan-destructive)';
      sure.setAttribute('aria-label', `${text('Delete for good')}: ${title}`);
      keep(sure, id, 'remove');
      act(sure, () => remove(alert));
      return;
    }
    const bin = iconButton(item, BIN, `${text('Delete')}: ${title}`);
    Object.assign(bin.style, side);
    keep(bin, id, 'remove');
    act(bin, () => {
      if (!fired) {
        return remove(alert);
      }
      confirming = id;
      show(last);
    });
  };

  const show = (board: Board) => {
    last = board;
    const { now, words, canWrite, symbol } = board;
    const { text } = words;
    const sections = sectionsOf(now.all);
    const names: Record<Section, string> = { active: text('Active'), paused: text('Paused'), fired: text('Fired') };
    const key = JSON.stringify([
      now.all,
      now.pending,
      now.all.map(board.reasonOf),
      canWrite,
      symbol,
      names,
      words.locale,
      words.timezone,
      confirming,
      board.channels,
    ]);
    if (key === written) {
      return;
    }
    written = key;
    const active = focusedIn(element);
    const focused = active && element.contains(active) ? active.getAttribute('data-focus') : null;
    const parts = focused ? [...element.querySelectorAll('[data-focus]')] : [];
    const keys = parts.map((each) => each.getAttribute('data-focus')!);
    element.replaceChildren();
    for (const section of ['active', 'paused', 'fired'] as const) {
      const alerts = sections[section];
      if (!alerts.length) {
        continue;
      }
      shielded(
        element,
        'div',
        {
          display: 'block',
          padding: '8px 10px 4px',
          color: MUTED,
          fontSize: '12px',
          lineHeight: '16px',
          fontWeight: '600',
        },
        { role: 'heading', 'aria-level': '3' },
      ).textContent = names[section];
      const list = shielded(element, 'div', { display: 'block' }, { role: 'list', 'aria-label': names[section] });
      for (const alert of alerts) {
        rowOf(list, alert, board);
      }
    }
    if (!now.all.length && now.status === 'ready') {
      shielded(element, 'div', { display: 'block', padding: '6px 10px', color: MUTED }).textContent =
        text('No alerts yet');
    }
    if (!focused) {
      return;
    }
    const same = found(focused);
    const next = same ?? besides(focused, keys) ?? element.querySelector<HTMLElement>('[data-focus]');
    if (next && !same) {
      scrollTo(next);
    }
    next?.focus({ preventScroll: true });
  };
  return {
    element,
    show,
    clear() {
      confirming = null;
      written = '';
      element.replaceChildren();
    },
    focus(id) {
      const row = found(`${id} edit`);
      row?.focus();
      return !!row;
    },
  };
}
