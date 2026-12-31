import { button, hasTouch } from '../controls/button.ts';
import { arrange, element, focusedIn, LINE, setText, shielded } from '../controls/element.ts';
import { DOWN, icon } from '../controls/icons.ts';
import { onLeave } from '../controls/leave.ts';
import { EDGE, fadeIn, GAP, popup } from '../controls/popup.ts';
import type { LegendParts, PaneRow } from '../controls/legend-view.ts';
import { setState } from '../controls/state.ts';
import { translate } from '../text.ts';
import type { Language } from '../types.ts';
import { LegendRowView, type RowPaint } from './row.ts';

/** The height of a button in the legend for a finger, in CSS pixels. */
const FOR_FINGER = 32;
/** Between two rows. */
const BETWEEN = 12;

interface OpenList {
  readonly element: HTMLElement;
  views: LegendRowView[];
  close(hadFocus?: boolean): void;
}

type Press = (event: MouseEvent) => boolean;

/**
 * The rows of the main pane that a trader has chosen, such as those of indicators, side by side in one line. It is as
 * high with one of them as with eight, so the prices below it stay where they are. What does not fit is in a list behind
 * the button at its end, and for a finger, which cannot pass over a row, the buttons of all rows are there too.
 */
export class LegendLine {
  readonly element = element(
    null,
    'div',
    { display: 'flex', alignItems: 'center', gap: `0 ${BETWEEN}px`, height: `${LINE}px`, whiteSpace: 'nowrap' },
    { 'data-part': 'legend-line' },
  );
  readonly opener: HTMLButtonElement;
  /** Whether the buttons of the rows are in the list only. */
  readonly hasAllButtons = hasTouch();
  private readonly dom: LegendParts;
  private readonly isMeant: Press;
  private readonly count: HTMLElement;
  private rows: readonly PaneRow[] = [];
  private paint!: RowPaint;
  private fitted = { key: '', count: 0, isShort: false };
  private list: OpenList | null = null;
  private needsOpener = false;

  /** `isMeant`: whether a press is for this button, and not for the one that was there before. */
  constructor(dom: LegendParts, press: { meant: Press; opened(keys: boolean): void }) {
    this.dom = dom;
    this.isMeant = press.meant;
    this.opener = button(null, { 'aria-expanded': 'false', 'aria-haspopup': 'dialog' });
    this.opener.dataset.part = 'legend-more';
    const height = hasTouch() ? FOR_FINGER : LINE;
    Object.assign(this.opener.style, {
      minHeight: `${height}px`,
      gap: '2px',
      padding: '0 5px',
      pointerEvents: 'auto',
      boxShadow: 'none',
      // A larger target for a finger in a line that is no higher.
      margin: `${(LINE - height) / 2}px 0`,
      border: '0',
      fontSize: 'inherit',
      lineHeight: `${LINE}px`,
    });
    this.count = shielded(this.opener, 'span', { pointerEvents: 'none' });
    icon(this.opener, DOWN, { color: 'var(--candlespan-muted-foreground)', pointerEvents: 'none' });
    // Safari would give the focus to the chart. The list would close for that, and open again with the click.
    this.opener.addEventListener('mousedown', (event) => this.list && event.preventDefault());
    this.opener.addEventListener('click', (event) => {
      if (!press.meant(event)) {
        return;
      }
      // The second tap of a double tap would close it again, or press what has come under it. A key has no `detail`.
      if (event.detail) {
        press.opened(false);
      }
      if (this.list) {
        this.list.close();
      } else {
        this.open();
      }
    });
  }

  /**
   * `views` are those of the rows, and `key` says of what else than their texts it depends how many of them fit.
   * `folded`: none does, whatever its width is.
   */
  show(
    rows: readonly PaneRow[],
    views: readonly LegendRowView[],
    key: string,
    folded: boolean,
    paint: RowPaint,
    language: Language | undefined,
  ): void {
    this.rows = rows;
    this.paint = paint;
    if (!rows.length) {
      return this.list?.close();
    }
    arrange(this.element, [...views.map(({ element }) => element), this.opener]);
    const name = translate(language, 'On chart: {count}', { count: rows.length });
    this.opener.setAttribute('aria-label', name);
    this.fit(views, key, folded);
    if (this.list) {
      this.showList(this.list);
    }
  }

  /** Whether the focus is on the button or in its list. */
  has(focused: Element | null): boolean {
    return focused !== null && (this.opener === focused || Boolean(this.list?.element.contains(focused)));
  }

  close(): void {
    this.list?.close(false);
  }

  private fit(views: readonly LegendRowView[], around: string, folded: boolean): void {
    const elements = views.map(({ element }) => element);
    const count = elements.length;
    const hasActions = this.hasAllButtons && this.rows.some(({ actions }) => actions?.length);
    const texts = this.rows.map(({ label, values, note }) =>
      [label, ...values.map(({ text }) => text), note?.text].join().replace(/\d/g, '0'),
    );
    const buttons = this.rows.map(({ actions }) => actions?.length);
    const key = JSON.stringify([around, texts, buttons, hasActions]);
    // Measuring makes the browser lay out the page in the middle of a frame.
    if (key !== this.fitted.key) {
      for (const { style } of [...elements, this.opener]) {
        style.display = 'flex';
      }
      setText(this.count, `+${count}`);
      const room = this.element.clientWidth;
      const button = this.opener.offsetWidth + BETWEEN;
      const measure = (isShort: boolean) => {
        for (const view of views) {
          view.setShort(isShort);
        }
        const ends = elements.map((row) => row.offsetLeft + row.offsetWidth - this.element.offsetLeft);
        const isWhole = ends.at(-1)! + (hasActions ? button : 0) <= room;
        return { key, count: isWhole ? count : ends.filter((end) => end + button <= room).length, isShort };
      };
      this.fitted = measure(false);
      if (this.fitted.count < count && this.rows.some(({ values }) => values.some(({ extra }) => extra))) {
        this.fitted = measure(true);
      }
    }
    // Also those that have come back to the line.
    for (const view of views) {
      view.setShort(this.fitted.isShort);
    }
    const shown = folded ? 0 : this.fitted.count;
    elements.forEach(({ style }, i) => (style.display = i < shown ? 'flex' : 'none'));
    setText(this.count, shown < count ? `+${count - shown}` : '');
    this.needsOpener = shown < count || hasActions;
    this.showOpener();
  }

  /** It stays as long as its list is open, also when every row fits meanwhile. */
  private showOpener(): void {
    const { root } = this.dom;
    const isShown = this.needsOpener || this.list !== null;
    if (!isShown && focusedIn(root) === this.opener) {
      root.focus({ preventScroll: true });
    }
    this.opener.style.display = isShown ? 'flex' : 'none';
  }

  private open(): void {
    const { root } = this.dom;
    const element = popup(
      root,
      { left: `${GAP}px`, zIndex: '1', padding: `${EDGE}px`, minWidth: '190px', maxWidth: `calc(100% - ${2 * GAP}px)` },
      // `data-scrolls`: a press or the wheel in it is none on the chart. With the tabindex the focus can be in it.
      { role: 'dialog', tabindex: '-1', 'data-part': 'legend-list', 'data-scrolls': '' },
    );
    element.style.pointerEvents = 'auto';
    const list: OpenList = {
      element,
      views: [],
      close: (hadFocus = element.contains(focusedIn(element))) => {
        if (this.list !== list) {
          return;
        }
        this.list = null;
        stay();
        element.remove();
        setState(this.opener, 'aria-expanded', false);
        this.showOpener();
        if (!hadFocus) {
          return;
        }
        this.opener.focus({ preventScroll: true });
        // The button can be gone with the last row, or hidden: in a low chart, or when all rows fit.
        if (focusedIn(root) !== this.opener) {
          root.focus({ preventScroll: true });
        }
      },
    };
    const stay = onLeave([element, this.opener], () => list.close(false));
    element.addEventListener('wheel', (event) => event.stopPropagation());
    element.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') {
        return;
      }
      // Not for the page: the same Escape could close the dialog that the chart is in.
      event.preventDefault();
      event.stopPropagation();
      list.close();
    });
    element.addEventListener('focusout', ({ relatedTarget }) => {
      if (relatedTarget && !element.contains(relatedTarget as Node) && relatedTarget !== this.opener) {
        list.close(false);
      }
    });
    this.list = list;
    setState(this.opener, 'aria-expanded', true);
    this.showList(list);
    fadeIn(element);
    element.focus({ preventScroll: true });
  }

  private showList(list: OpenList): void {
    const { element } = list;
    const { root, header } = this.dom;
    const isNew = list.views.length !== this.rows.length;
    element.setAttribute('aria-label', this.opener.getAttribute('aria-label')!);
    const before = list.views;
    list.views = this.rows.map(({ key, label, layer }) => {
      const known = before.find((view) => view.key === (key ?? label) && view.layer === layer);
      return known ?? new LegendRowView(key ?? label, layer, this.isMeant, true);
    });
    const focused = focusedIn(element);
    const loses =
      before.some((view) => !list.views.includes(view) && view.element.contains(focused)) ||
      list.views.some((view, i) => view.loses(focused, this.rows[i]!));
    // This runs code of the page, which may close the list or change what the chart shows.
    if (loses) {
      element.focus({ preventScroll: true });
    }
    if (this.list !== list) {
      return;
    }
    list.views.forEach((view, i) => view.show(this.inList(this.rows[i]!, list), this.paint));
    arrange(
      element,
      list.views.map((view) => view.element),
    );
    if (!isNew) {
      return;
    }
    // Below the line, and in a low chart as far up as it has to be.
    const below = header.offsetTop + this.element.offsetTop + LINE + GAP / 2;
    element.style.maxHeight = `${root.clientHeight - 2 * GAP}px`;
    element.style.top = `${Math.max(GAP, Math.min(below, root.clientHeight - GAP - element.offsetHeight))}px`;
  }

  /** What opens something needs the room of the list, and gives the focus back to the button that stays. */
  private inList(row: PaneRow, list: OpenList): PaneRow {
    const actions = row.actions?.map((action) => ({
      ...action,
      run: (button: HTMLElement) => {
        if (action.icon !== 'settings') {
          return action.run(button);
        }
        list.close();
        action.run(this.opener);
      },
    }));
    return { ...row, actions };
  }
}
