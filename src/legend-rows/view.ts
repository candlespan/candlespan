import { arrange, element, focusedIn, LINE } from '../controls/element.ts';
import { lateColors } from '../controls/late-color.ts';
import {
  LEFT,
  outlined,
  PADDING,
  shownBottom,
  type LegendLook,
  type LegendParts,
  type LegendView,
  type PaneRow,
  type PaneRows,
  type RowsPaint,
  type Said,
} from '../controls/legend-view.ts';
import { createPressGuard } from '../controls/meant.ts';
import { rowFinders } from '../controls/row-at.ts';
import type { Layer, LegendRow } from '../module-types.ts';
import { translate } from '../text.ts';
import type { Theme } from '../types.ts';
import { LegendLine } from './line.ts';
import { isSeen, LegendRowView, type RowPaint } from './row.ts';

/** A main pane lower than this has only the button of the line: more would leave no place for marks at its edges. */
const LOW_PANE = 110;

/** What a trader has to know, or can only press in the row itself. A quiet note is no news, also with `always`. */
const isAlone = ({ always, note, actions }: PaneRow) =>
  note?.kind === 'error' || (always && !note) || actions?.some(isSeen);

/** It comes and goes with what a trader does, so it stands behind the line, which stays where it is. */
const isUndo = ({ actions }: PaneRow) => actions?.some(({ icon }) => icon === 'undo');

/** A row with a line of its own, or with several. */
const ALONE = { display: 'flex', flex: '', flexWrap: 'wrap', maxWidth: '100%' };

/** Without what stands only in a menu. */
const buttonsOf = ({ actions }: PaneRow) => actions?.filter(({ icon }) => icon !== 'hide');

/** The elements of the rows that are `wanted`, out of a view for each row. */
const elementsOf = (rows: readonly PaneRow[], views: readonly LegendRowView[], wanted: (row: PaneRow) => unknown) =>
  views.filter((_, i) => wanted(rows[i]!)).map(({ element }) => element);

function isOver(
  element: HTMLElement,
  { clientX, clientY }: { readonly clientX: number; readonly clientY: number },
): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
}

/** Those of one theme, which is another object for each. */
const colorsOf = new WeakMap<Theme, ReturnType<typeof lateColors>>();
function colorsFor(theme: Theme): ReturnType<typeof lateColors> {
  const colors = colorsOf.get(theme) ?? lateColors(theme);
  colorsOf.set(theme, colors);
  return colors;
}

/** Only the buttons of the rows take the pointer, everything else lets it through to the chart. */
export class RowsView implements LegendView {
  said: readonly Said[] = [];
  written: unknown = [];
  private readonly parts: LegendParts;
  private readonly press = createPressGuard();
  private readonly rowsLine: LegendLine;
  private readonly controller = new AbortController();
  private readonly boxes: HTMLElement[] = []; // of the panes below the main one
  private panes: readonly PaneRows[] = [];
  private views: LegendRowView[][] = []; // of each pane, the main one first
  /** The last row of each layer, also while it has none: what a button has opened gives the focus back to that button. */
  private readonly known = new WeakMap<Layer, LegendRowView>();
  private inLine: readonly PaneRow[] = [];
  private rows: readonly PaneRow[] = []; // of all panes, as `views`, with all their actions
  private look!: LegendLook;
  private paint!: RowsPaint;
  private focused: Element | null = null; // before the rows were put in their places
  private calls = 0;

  constructor(parts: LegendParts) {
    this.parts = parts;
    this.rowsLine = new LegendLine(parts, this.press);
    const { signal } = this.controller;
    parts.root.addEventListener('pointermove', (event) => event.pointerType !== 'touch' && this.hover(event), {
      signal,
    });
    parts.root.addEventListener('pointerleave', () => this.hover(null), { signal });
    rowFinders.set(parts.root, {
      at: (point) => this.rowOf((view) => view.element.style.visibility !== 'hidden' && isOver(view.element, point)),
      of: (layer) => this.rowOf((view) => view.layer === layer),
    });
  }

  get line(): HTMLElement {
    return this.rowsLine.element;
  }

  get main(): readonly HTMLElement[] {
    return [this.line, ...(this.views[0] ?? []).map(({ element }) => element)];
  }

  /**
   * The row of a layer keeps its elements while its key stays, also in another pane and after a time without a row. The
   * key alone is not enough: with the same indicator twice, a focused button of the one that goes would become the button
   * of the other.
   */
  take(panes: readonly PaneRows[], look: LegendLook, paint: RowsPaint): boolean {
    const { root } = this.parts;
    const call = ++this.calls;
    // What a trader has to know is in the main pane if its own one is too low.
    const isHidden = ({ height }: PaneRows, pane: number) => pane > 0 && height <= LINE;
    const moved = panes.flatMap((pane, i) => (isHidden(pane, i) ? pane.rows.filter(isAlone) : []));
    const placed = !moved.length
      ? panes
      : panes.map((pane, i) =>
          i ? { ...pane, rows: isHidden(pane, i) ? [] : pane.rows } : { ...pane, rows: [...pane.rows, ...moved] },
        );
    // For a finger the buttons of these are in the list.
    const given = placed.map((pane, i) => ({
      ...pane,
      rows: pane.rows.map((row) => ({
        ...row,
        actions: i || !this.rowsLine.hasAllButtons || isAlone(row) ? buttonsOf(row) : undefined,
      })),
    }));
    const shown = this.views.flat();
    const wanted = new Set<LegendRowView>();
    const next = given.map(({ rows }) =>
      rows.map(({ label, key = label, layer }) => {
        const view =
          [...shown, this.known.get(layer)].find(
            (each) => each?.key === key && each.layer === layer && !wanted.has(each),
          ) ?? new LegendRowView(key, layer, this.press.meant);
        wanted.add(view);
        this.known.set(layer, view);
        return view;
      }),
    );
    const gone = shown.filter((view) => !wanted.has(view));
    for (const view of gone) {
      view.forgetMouse();
    }
    // A row has told its module, which may have changed what the chart shows: then these rows are old.
    if (call !== this.calls) {
      return false;
    }
    this.focused = focusedIn(root);
    const goes =
      (this.rowsLine.has(this.focused) && !placed[0]?.rows.some((row) => !isAlone(row))) ||
      gone.some((view) => view.element.contains(this.focused)) ||
      next.some((views, pane) => views.some((view, i) => view.loses(this.focused, given[pane]!.rows[i]!)));
    if (goes) {
      // The place of a keyboard user would be lost with the button. This runs code of the page, which may change what
      // the chart shows: then these rows are old.
      root.focus({ preventScroll: true });
      if (call !== this.calls) {
        return false;
      }
    }
    this.inLine =
      placed[0]?.rows.filter((row) => !isAlone(row)).map((row) => ({ ...row, actions: buttonsOf(row) })) ?? [];
    this.rows = placed.flatMap(({ rows }) => rows);
    Object.assign(this, { panes: given, views: next, look, paint });
    const all = given.flatMap(({ rows }) => rows);
    this.said = all
      .filter(({ always, note }) => (note ? note.kind === 'error' : always))
      .map(({ layer, label, note }) => ({
        about: layer,
        note: note?.text,
        text: note ? `${label}: ${note.text}` : label,
      }));
    this.written = given.map(({ rows }) =>
      rows.map(({ label, values, actions, note, always }) => [label, values, actions?.length, note, always]),
    );
    return true;
  }

  place(box: HTMLElement, notes: readonly HTMLElement[]): void {
    const {
      look,
      panes,
      views,
      paint: { theme, noteLine, language },
    } = this;
    const { root, header } = this.parts;
    const paint: RowPaint = {
      colors: colorsFor(theme),
      noteLine,
      text: theme.text,
      late: translate(language, ', late'),
    };
    for (const each of this.boxes.splice(Math.max(0, panes.length - 1))) {
      each.remove();
    }
    panes.forEach(({ rows }, pane) => rows.forEach((row, i) => this.showRow(row, views[pane]![i]!, !pane, paint)));
    const main = panes[0]?.rows ?? [];
    const some = (wanted: (row: PaneRow) => unknown) => elementsOf(main, views[0] ?? [], wanted);
    const line = (views[0] ?? []).filter((_, i) => !isAlone(main[i]!));
    arrange(box, [
      ...notes,
      ...some((row) => isAlone(row) && !isUndo(row)),
      ...(line.length ? [this.line] : []),
      ...some(isUndo),
    ]);
    // In the order of the panes, also for the Tab key.
    let last = header;
    const side = {
      left: `${LEFT - PADDING}px`,
      right: `${look.width - look.plot + LEFT}px`,
      textShadow: outlined(look.surface),
    };
    panes.slice(1).forEach(({ top, height, rows }, i) => {
      const own = (this.boxes[i] ??= element(null, 'div', { position: 'absolute', pointerEvents: 'none' }));
      arrange(
        own,
        views[i + 1]!.map(({ element }) => element),
      );
      Object.assign(own.style, { ...side, top: `${top + 1}px`, maxHeight: `${Math.max(0, height - 1)}px` });
      if (!rows.length) {
        return own.remove();
      }
      if (last.nextElementSibling !== own) {
        last.after(own);
      }
      last = own;
    });
    const isLow = panes.length > 0 && panes[0]!.height < LOW_PANE;
    this.rowsLine.show(this.inLine, line, JSON.stringify([look, root.style.fontFamily]), isLow, paint, language);
  }

  private showRow(row: PaneRow, view: LegendRowView, isMain: boolean, paint: RowPaint): void {
    const { surface, background, paneBackground } = this.look;
    const isInLine = isMain && !isAlone(row);
    view.show(row, paint);
    // The same row can come from another pane. In the line its whole width is measured.
    const place = isInLine ? { flex: 'none', flexWrap: 'nowrap', maxWidth: 'none', visibility: '' } : ALONE;
    const backgroundColor = isAlone(row) ? surface : isMain ? background : paneBackground;
    Object.assign(view.element.style, { ...place, backgroundColor, padding: `0 ${PADDING}px` });
    view.setSwaps(isInLine);
    if (!isInLine) {
      view.setShort(false);
    }
  }

  finish(): void {
    // Where a pane has no room for that one line more, its rows go over the axis and are not hidden. Over all of it: what
    // a background leaves of a label could be misread.
    const low = this.boxes.filter((box) => box.scrollHeight > box.clientHeight);
    for (const { style } of low) {
      style.right = style.left;
    }
    this.hideCut();
  }

  /** A number that is cut can be misread, and a button that is cut could still be reached with the Tab key. */
  private hideCut(): void {
    const {
      focused,
      line,
      parts: { root, header },
    } = this;
    // Everything is measured before the first change, or the browser would have to lay out the page for every row.
    const measured = this.views.flatMap((views, i) => {
      if (!views.length) {
        return [];
      }
      const end = header.getBoundingClientRect().bottom;
      const around = i ? this.boxes[i - 1]!.getBoundingClientRect().bottom : end;
      const top = i ? end : -Infinity;
      // The rows of the line are whole or hidden with it.
      const own = views.map(({ element }) => element).filter((each) => i || each.parentElement !== line);
      return [...own, ...(i ? [] : [line])].map((element) => {
        const row = element.getBoundingClientRect();
        // Half a pixel for rounding.
        return { element, cut: row.bottom > around + 0.5 || row.top < top - 0.5 };
      });
    });
    for (const { element, cut } of measured) {
      element.style.visibility = cut ? 'hidden' : '';
    }
    if (line.style.visibility) {
      this.rowsLine.close();
    }
    const row = measured.find(({ element }) => element.contains(focused));
    // On the way to another pane it has lost the focus. Last, because this runs code of the page.
    if (row) {
      (row.cut ? root : (focused as HTMLElement)).focus({ preventScroll: true });
    }
  }

  heights(): number[] {
    return this.panes.slice(1).map(({ top, height }, i) => {
      const bottom = shownBottom(this.views[i + 1]!.map(({ element }) => element));
      return bottom && Math.min(height, this.boxes[i]!.offsetTop + bottom - top);
    });
  }

  /** Its actions give the focus back to their buttons, or to the one that opens the list with them. */
  private rowOf(is: (view: LegendRowView) => boolean): LegendRow | null {
    const at = this.views.flat().findIndex(is);
    const [view, row] = [this.views.flat()[at], this.rows[at]];
    if (!view || !row) {
      return null;
    }
    return {
      ...row,
      actions: row.actions?.map((action) => ({
        ...action,
        run: () => action.run(view.buttonOf(action.icon, action.label) ?? this.rowsLine.opener),
      })),
    };
  }

  hover(point: { readonly clientX: number; readonly clientY: number } | null): void {
    for (const row of this.views.flat()) {
      if (!row.asksForMouse) {
        continue;
      }
      row.hover(point !== null && !row.element.closest('[inert]') && isOver(row.element, point));
    }
  }

  destroy(): void {
    this.rowsLine.close();
    this.controller.abort();
  }
}
