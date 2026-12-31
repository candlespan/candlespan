import { createCapsule } from '../controls/capsule.ts';
import { arrange, element, focusedIn, PLAIN_TEXT, shielded } from '../controls/element.ts';
import type { Elements } from '../host/attached-module.ts';

// `minmax(0, …)`: what the row and the side take, the chart gives. An area that nothing is in takes no place.
const BESIDE = '"row row row" auto "left chart side" minmax(0, 1fr) / auto minmax(0, 1fr) fit-content(50%)';
const BELOW = '"row" auto "chart" minmax(0, 1fr) "side" fit-content(60%) "dock" auto / minmax(0, 1fr)';
/** CSS pixels of chart, left and side together. Below it what stands at the end of the row goes into the dock too. */
const MIN_WIDTH_BESIDE = 640;

// Of the elements at the end. In the dock they stay in one line, which can be pushed sideways. It has no `position`, so
// it does not cut off the lists that open from it.
const IN_ROW = {
  display: 'flex',
  flexWrap: 'wrap',
  overflow: 'visible',
  gap: '4px 8px',
  margin: '0 0 0 auto',
  padding: '0',
};
const IN_DOCK = { display: 'grid', overflow: 'auto hidden', gap: '8px', margin: '0', padding: '9px 12px' };

// What opens from the row or from the dock begins a little beside its controls.
const POPUP_EDGE = 'calc(100% - 2px)';

// To the chart, on whatever side that is.
const LINE = { boxShadow: '0 0 0 1px var(--candlespan-border)' };

// As in the chart.
const TEXT = { fontSize: '12px', lineHeight: '18px', textAlign: 'left', ...PLAIN_TEXT, direction: 'ltr' } as const;

/** In the dock the button that says a state stands first. */
const ledBy = (elements: readonly HTMLElement[]) =>
  [...elements].sort((a, b) => Number('leads' in b.dataset) - Number('leads' in a.dataset));

/** An element of the page, and what holds the row and the dock in it. */
export interface RowPlace {
  readonly page: HTMLElement;
  readonly holder: HTMLElement;
}

/** Elements of modules around a chart, and so outside of the element that listens for the input of the chart. */
export class Surroundings {
  readonly row: HTMLElement;
  readonly side: HTMLElement;
  /** A bar beside the chart. Below a narrow one, and with a row for several charts, there is no room for it: then it is not shown. */
  readonly left: HTMLElement;
  /** Takes no room itself. A dialog that is open lies over the page wherever it is. */
  readonly over: HTMLElement;
  /** Below everything else, for the thumb. */
  readonly dock: HTMLElement;
  /** What holds the elements of this chart in an element of the page, by that. It takes part in the layout of the page. */
  readonly inPage = new Map<HTMLElement, HTMLElement>();
  /** Of the row and the dock, outside of the grid. */
  place: RowPlace | null = null;
  private readonly end: HTMLElement; // in the row or in the dock
  private readonly capsules = new WeakMap<HTMLElement, HTMLElement>(); // by the first one in it
  private readonly chart: HTMLElement;
  private readonly grid: HTMLElement; // around all of them, in the page only while there is something besides the chart
  private readonly resized: ResizeObserver; // of the grid, while there is more than the row
  private readonly onPlace: () => void;
  private wanted: Elements = { top: [], end: [], left: [], side: [], over: [], inPage: new Map() };
  private beside = false; // the side stands beside the chart
  private inRow = false; // the end stands in the row
  private arranging = false;
  private height = 0;
  private destroyed = false;

  /** `onPlace` hears of a new holder in `inPage`, which needs colors and a language. */
  constructor(chart: HTMLElement, onPlace: () => void) {
    this.chart = chart;
    this.onPlace = onPlace;
    // A grid of its own, because the container of the page may lay out its children in any way.
    this.grid = element(null, 'div', {
      display: 'grid',
      gridTemplate: BELOW,
      width: '100%',
      height: '100%',
      padding: '0',
      minWidth: '0',
      minHeight: '0',
      // The row lies above the chart, for lists that open from it, but not above the page.
      isolation: 'isolate',
      // Or the side would be on the left in a right-to-left page.
      direction: 'ltr',
    });
    this.row = element(
      null,
      'div',
      {
        position: 'relative',
        zIndex: '2', // the list of the search lies over the settings, which open from the dock
        gridArea: 'row',
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px 8px',
        padding: '11px 14px 9px',
        ...LINE,
        ...TEXT,
      },
      { 'data-part': 'top-row' },
    );
    const inOneLine = { gridAutoFlow: 'column', gridAutoColumns: 'max-content', scrollbarWidth: 'none' };
    // What it does not get from the row or the dock, a rule of the page could give to the buttons in it.
    this.end = shielded(null, 'div', { ...IN_DOCK, ...inOneLine, alignItems: 'center' });
    this.dock = element(
      null,
      'div',
      { position: 'relative', zIndex: '1', gridArea: 'dock', minWidth: '0', padding: '0', ...LINE, ...TEXT },
      { 'data-part': 'dock' },
    );
    this.over = element(null, 'div', { display: 'contents', ...TEXT }, { 'data-part': 'over' });
    for (const [part, top, bottom] of [
      [this.row, POPUP_EDGE, 'auto'],
      [this.dock, 'auto', POPUP_EDGE],
    ] as const) {
      part.style.setProperty('--candlespan-popup-top', top);
      part.style.setProperty('--candlespan-popup-bottom', bottom);
    }
    this.dock.style.setProperty('--candlespan-button', '1.5'); // 48 px, and 44 px in a capsule
    this.side = element(
      null,
      'div',
      {
        position: 'relative', // or what is absolute in it would not scroll with it
        isolation: 'isolate', // or a `zIndex` in it would count against the row
        gridArea: 'side',
        padding: '0',
        overflow: 'auto',
        overscrollBehavior: 'contain',
        ...LINE,
        ...TEXT,
      },
      { 'data-part': 'side' },
    );
    this.left = element(
      null,
      'div',
      { gridArea: 'left', display: 'none', minHeight: '0', padding: '0', ...LINE, ...TEXT },
      { 'data-part': 'left' },
    );
    // A frame later: Safari reports a size that changes again inside of the observer as an error of the page.
    this.resized = new ResizeObserver(() =>
      requestAnimationFrame(() => this.destroyed || (this.layOut() && this.set({ ...this.wanted }))),
    );
  }

  /** Without elements the page is as if there were only the chart. */
  set(elements: Elements): void {
    this.wanted = elements;
    // An element that enters or leaves the page can run code, and that may change the modules. The newest list wins.
    if (this.arranging) {
      return;
    }
    this.arranging = true;
    try {
      for (let done: Elements | undefined; done !== this.wanted && !this.destroyed;) {
        done = this.wanted;
        const { top, end, left, side, over, inPage } = done;
        const loses = (part: HTMLElement, elements: readonly HTMLElement[]) =>
          part.contains(focusedIn(part)) && !elements.some((element) => element.contains(focusedIn(part)));
        // Before it goes, or the focus would be nowhere, and a dialog of the page that keeps it would take it.
        const losesInPage = [...this.inPage].some(([page, holder]) => loses(holder, inPage.get(page) ?? []));
        if (
          losesInPage ||
          loses(this.end, end) ||
          loses(this.row, [...top, this.end]) ||
          loses(this.left, left) ||
          loses(this.side, side) ||
          loses(this.over, over)
        ) {
          this.chart.focus({ preventScroll: true });
        }
        const focused = focusedIn(this.chart) as HTMLElement | null;
        this.show(left.length + side.length + over.length + (this.place ? 0 : top.length + end.length) > 0);
        // Not only with the next frame: a module can give the focus at once, and the browser scrolls to where that is now.
        this.layOut();
        this.resized.disconnect();
        if (end.length + left.length + side.length > 0) {
          for (const each of [this.grid, ...(this.place ? [this.place.page] : [])]) {
            this.resized.observe(each);
          }
        }
        const { inRow } = this;
        const ends = end.length ? [this.end] : [];
        arrange(this.end, this.joined(inRow ? end : ledBy(end), inRow));
        this.fill(this.row, [...this.joined(top), ...(inRow ? ends : [])]);
        this.fillLeft(left);
        this.fillSide(side);
        this.fill(this.dock, inRow ? [] : ends);
        this.fill(this.over, [...new Set(over)]);
        this.fillPage(inPage);
        // Moving it took the focus.
        if (focused?.isConnected && focusedIn(this.chart) !== focused) {
          focused.focus({ preventScroll: true });
        }
      }
    } catch (error) {
      // Moving the chart takes the focus from it, and the page may destroy the chart when it hears of that.
      if (!this.destroyed) {
        throw error;
      }
    } finally {
      this.arranging = false;
      // Again: what was going on may have put something back.
      if (this.destroyed) {
        this.destroy();
      }
    }
  }

  setPlace(place: RowPlace | null): void {
    this.place?.holder.remove();
    this.place = place;
    // Down from the dock too, because nothing is below it there.
    this.dock.style.setProperty('--candlespan-popup-top', place ? POPUP_EDGE : 'auto');
    this.dock.style.setProperty('--candlespan-popup-bottom', place ? 'auto' : POPUP_EDGE);
    this.setHeight(this.height);
    this.set({ ...this.wanted });
  }

  /** Of the chart. Popups that open from the row or the dock have to end inside of it. */
  setHeight(height: number): void {
    this.height = height;
    // In the page whoever has put them there measures.
    if (!this.place) {
      for (const part of [this.row, this.dock]) {
        part.style.setProperty('--candlespan-height', `${height}px`);
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.resized.disconnect();
    this.place?.holder.remove();
    this.grid.remove();
    for (const holder of this.inPage.values()) {
      holder.remove();
    }
  }

  private fill(part: HTMLElement, children: readonly HTMLElement[]): void {
    const { grid, row, over, place } = this;
    const parent = place && part !== over ? place.holder : grid;
    if (!children.length) {
      part.remove();
    } else if (part.parentNode !== parent) {
      part === row ? parent.prepend(part) : parent.append(part);
    }
    arrange(part, children);
  }

  private fillPage(wanted: Elements['inPage']): void {
    const { inPage } = this;
    for (const [page, holder] of inPage) {
      if (wanted.has(page)) {
        continue;
      }
      inPage.delete(page);
      holder.remove();
    }
    for (const [page, elements] of wanted) {
      let holder = inPage.get(page);
      if (!holder) {
        holder = element(page, 'div', { display: 'contents', ...TEXT }, { 'data-part': 'in-page' });
        inPage.set(page, holder);
        this.onPlace();
      }
      arrange(holder, this.joined(elements));
    }
  }

  /** Buttons of one kind side by side are in a capsule that they share. In the dock all are icons. */
  private joined(elements: readonly HTMLElement[], inRow = true): HTMLElement[] {
    const runs: HTMLElement[][] = [];
    for (const element of new Set(elements)) {
      const { kind } = element.dataset;
      const last = runs.at(-1);
      if (kind && (inRow ? last?.[0]!.dataset.kind === kind : last?.[0]!.dataset.kind)) {
        last!.push(element);
      } else {
        runs.push([element]);
      }
    }
    return runs.map((run) => {
      const [first] = run as [HTMLElement];
      if (run.length === 1) {
        return first;
      }
      const capsule = this.capsules.get(first) ?? createCapsule({ 'data-part': 'capsule' });
      this.capsules.set(first, capsule);
      // One that is wider than the chart breaks as the row does. In the dock `more` or a push shows the rest.
      Object.assign(
        capsule.style,
        inRow ? { flex: '0 1 auto', flexWrap: 'wrap' } : { flex: 'none', flexWrap: 'nowrap' },
      );
      arrange(capsule, run);
      return capsule;
    });
  }

  private fillLeft(elements: readonly HTMLElement[]): void {
    const { chart, grid, left } = this;
    if (!elements.length) {
      left.remove();
    } else if (!grid.contains(left)) {
      chart.before(left);
    }
    left.style.display = this.beside && !this.place ? 'flex' : 'none';
    arrange(left, [...new Set(elements)]);
  }

  /** What has come last stands on top, whatever the order of the modules is: nothing opens below what was there before. */
  private fillSide(elements: readonly HTMLElement[]): void {
    const { chart, grid, side } = this;
    if (!elements.length) {
      side.remove();
    } else if (!grid.contains(side)) {
      chart.after(side);
    }
    const before = ([...side.children] as HTMLElement[]).filter((element) => elements.includes(element));
    const came = elements.filter((element) => !before.includes(element)).reverse();
    arrange(side, [...new Set([...came, ...before])]);
    // The browser would keep what is in sight there.
    if (came.length) {
      side.scrollTop = 0;
    }
  }

  /** Whether it is another one than before. */
  private layOut(): boolean {
    const [width, rowWidth] = [this.grid.clientWidth, (this.place?.page ?? this.grid).clientWidth];
    // In a hidden chart everything stays where it is.
    const beside = width ? width >= MIN_WIDTH_BESIDE : this.beside;
    const inRow = rowWidth ? rowWidth >= MIN_WIDTH_BESIDE : this.inRow;
    if (beside === this.beside && inRow === this.inRow) {
      return false;
    }
    this.beside = beside;
    this.inRow = inRow;
    this.grid.style.gridTemplate = beside ? BESIDE : BELOW;
    Object.assign(this.end.style, inRow ? IN_ROW : IN_DOCK);
    // A width that follows the content leaves no room for a scrollbar, so it would cover the content.
    this.side.style.scrollbarGutter = beside ? 'stable' : 'auto';
    return true;
  }

  private show(visible: boolean): void {
    const { chart, grid } = this;
    if (visible === grid.contains(chart)) {
      return;
    }
    const active = focusedIn(chart);
    const focused = chart.contains(active) ? (active as HTMLElement) : null;
    const ring = chart.querySelector<HTMLElement>('[data-part=focus-ring]');
    const ringHidden = ring?.style.display === 'none';
    if (visible) {
      chart.replaceWith(grid);
    } else {
      grid.replaceWith(chart);
    }
    if (visible) {
      grid.append(chart);
    }
    chart.style.gridArea = visible ? 'chart' : '';
    // Moving it took the focus.
    focused?.focus({ preventScroll: true });
    // That can count as focus by keyboard, and somebody who has pressed the chart with a mouse had no ring.
    if (ringHidden) {
      ring!.style.display = 'none';
    }
  }
}
