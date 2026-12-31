import { FONT, iconButton, nameButton } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { LEFT, RIGHT } from '../controls/icons.ts';
import { itemStyle, markItem } from '../controls/popup.ts';
import { formatPrice } from '../scale/price-labels.ts';
import { PAGE, pageOf, type Entry, type Section } from './entries.ts';
import type { Placed } from './groups.ts';
import { drawMark } from './mark.ts';
import type { Scene } from './scene.ts';
import { noteOf, timeOf, titleOf } from './words.ts';

const MUTED = 'var(--candlespan-muted-foreground)';

export interface ListView {
  readonly element: HTMLElement;
  /** `isGroup`: they are of one sign, and need no headings. */
  show(entries: readonly Entry[], isGroup: boolean, scene: Scene): void;
  /** The first page again. */
  reset(): void;
  /** To the row of this one, and its page. False: it is gone. */
  focus(id: string): boolean;
}

/** 50 at a time. Tab gets to one of them, and the arrows to the others. */
export function listView(meant: (event: MouseEvent) => boolean, pick: (id: string) => void): ListView {
  const element = shielded(null, 'div', { display: 'none', flexDirection: 'column', flex: '0 1 auto', minHeight: '0' });
  const scroller = shielded(element, 'div', {
    display: 'block',
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    margin: '0 -10px',
    scrollPadding: '30px 0',
  });
  const pager = shielded(element, 'div', {
    display: 'none',
    alignItems: 'center',
    flex: 'none',
    gap: '4px',
    paddingTop: '10px',
  });
  const range = shielded(
    pager,
    'span',
    { display: 'block', flex: '1', color: MUTED, fontVariantNumeric: 'tabular-nums' },
    { 'aria-live': 'polite' },
  );
  const [previous, next] = [iconButton(pager, LEFT, '', 24), iconButton(pager, RIGHT, '', 24)];
  let page = 0;
  let written = '';
  let last: Parameters<ListView['show']> | undefined;
  const rows = new Map<string, HTMLButtonElement>();

  const rowOf = (parent: HTMLElement, { event }: Placed, title: string, details: readonly string[], scene: Scene) => {
    const item = shielded(parent, 'div', { display: 'block' }, { role: 'listitem' });
    // Everything in it, with the symbol: a screen reader gets there without the heading.
    const name = [scene.symbol, scene.looks.label(event.kind), title, ...details].join(', ');
    const row = shielded(
      item,
      'button',
      { ...itemStyle(), gap: '10px', alignItems: 'flex-start', border: '0' },
      { type: 'button', 'aria-label': name, tabindex: '-1' },
    );
    drawMark(row, event.kind, event, scene);
    const words = shielded(row, 'span', { display: 'block', flex: '1', minWidth: '0', pointerEvents: 'none' });
    shielded(words, 'span', { display: 'block', fontVariantNumeric: 'tabular-nums' }).textContent = title;
    shielded(words, 'span', { display: 'block', color: MUTED, fontSize: '12px', lineHeight: '16px' }).textContent =
      details.join(' · ');
    for (const [type, mark] of [
      ['pointerenter', 'hovered'],
      ['pointerleave', 'none'],
    ] as const) {
      row.addEventListener(
        type,
        ({ pointerType }) => pointerType !== 'touch' && focusedIn(row) !== row && markItem(row, mark),
      );
    }
    row.addEventListener('focus', () => {
      for (const each of rows.values()) {
        each.tabIndex = each === row ? 0 : -1;
      }
      if (row.matches(':focus-visible')) {
        markItem(row, 'next');
      }
    });
    row.addEventListener('blur', () => markItem(row, 'none'));
    row.addEventListener('keydown', (event) => event.key === 'Enter' && event.repeat && event.preventDefault());
    row.addEventListener('click', (press) => meant(press) && pick(event.id));
    rows.set(event.id, row);
  };

  const show: ListView['show'] = (entries, isGroup, scene) => {
    last = [entries, isGroup, scene];
    const { words, looks, now } = scene;
    const { text, locale } = words;
    const names: Record<Section, string> = {
      view: text('In view'),
      waiting: text('No bar yet'),
      upcoming: text('Upcoming'),
      pending: text('Date pending'),
    };
    const shown = pageOf(entries, page);
    page = shown.page;
    const count = (value: number) => formatPrice(value, undefined, locale);
    const total = entries.length;
    pager.style.display = total > PAGE ? 'flex' : 'none';
    setText(
      range,
      text('{first}–{last} of {total}', {
        first: count(shown.first + 1),
        last: count(shown.first + shown.items.length),
        total: count(total),
      }),
    );
    nameButton(previous, text('Previous'));
    nameButton(next, text('Next'));
    // Not `disabled`: that would take the focus.
    previous.setAttribute('aria-disabled', String(!shown.first));
    next.setAttribute('aria-disabled', String(!shown.hasMore));
    for (const each of [previous, next]) {
      each.style.opacity = each.getAttribute('aria-disabled') === 'true' ? '0.4' : '1';
    }

    const lines = shown.items.map(({ placed, section }) => {
      const { event } = placed;
      const note = noteOf(placed, words, now, scene.hasNoRoom(placed));
      // The heading has said it, or the time does.
      const details =
        note === null || (!isGroup && note === names[section]) || !Number.isFinite(placed.time)
          ? [timeOf(event, words)]
          : [timeOf(event, words), note];
      return { placed, section, title: looks.words(event) ?? titleOf(event, words), details };
    });
    const empty = total ? null : text('No events here');
    const key = JSON.stringify([
      lines.map(({ placed: { event }, ...line }) => [
        event,
        line.section,
        line.title,
        line.details,
        looks.color(event),
      ]),
      empty,
      names,
      isGroup,
      scene.symbol,
      scene.colors,
    ]);
    if (key === written) {
      return;
    }
    written = key;
    const ids = [...rows.keys()];
    const was = ids.findIndex((id) => rows.get(id) === focusedIn(scroller));
    rows.clear();
    scroller.replaceChildren();
    let list = scroller;
    let section: Section | undefined;
    for (const line of lines) {
      if (line.section !== section) {
        section = line.section;
        if (!isGroup) {
          shielded(
            scroller,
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
        }
        if (!isGroup || list === scroller) {
          list = shielded(
            scroller,
            'div',
            { display: 'block' },
            { role: 'list', ...(!isGroup && { 'aria-label': names[section] }) },
          );
        }
      }
      rowOf(list, line.placed, line.title, line.details, scene);
    }
    if (empty) {
      shielded(scroller, 'div', { display: 'block', padding: '6px 10px', color: MUTED }).textContent = empty;
    }
    const [first] = rows.values();
    if (first) {
      first.tabIndex = 0;
    }
    if (was < 0) {
      return;
    }
    // One that is gone has another one in its place, or before it. The browser may scroll the list to that.
    const same = rows.get(ids[was]!);
    if (same) {
      same.focus({ preventScroll: true });
    } else {
      ([...rows.values()][was] ?? [...rows.values()].at(-1))?.focus();
    }
  };

  for (const [button, step] of [
    [previous, -1],
    [next, 1],
  ] as const) {
    button.addEventListener('click', (press) => {
      if (button.getAttribute('aria-disabled') === 'true' || !meant(press) || !last) {
        return;
      }
      page += step;
      show(...last);
      scroller.scrollTop = 0;
    });
  }
  scroller.addEventListener('keydown', (event) => {
    const all = [...rows.values()];
    const at = all.indexOf(focusedIn(scroller) as HTMLButtonElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[
      event.key
    ];
    if (to === undefined || at < 0) {
      return;
    }
    event.preventDefault();
    all[to]?.focus();
  });
  Object.assign(element.style, FONT);
  return {
    element,
    show,
    reset() {
      page = 0;
      scroller.scrollTop = 0;
    },
    focus(id) {
      const at = last?.[0].findIndex(({ placed }) => placed.event.id === id) ?? -1;
      if (at < 0) {
        return false;
      }
      page = Math.floor(at / PAGE);
      show(...last!);
      rows.get(id)!.focus();
      return true;
    },
  };
}
