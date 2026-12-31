import { arrange, element, setText } from '../controls/element.ts';
import {
  bottomOf,
  LEFT,
  outlined,
  PADDING,
  shownBottom,
  type LegendLook,
  type LegendView,
  type PaneRows,
  type RowsPaint,
  type Said,
} from '../controls/legend-view.ts';
import { spokenText } from '../controls/spoken.ts';
import type { ChartDom } from './chart-dom.ts';
import { LegendFade, type Box, type Crosshair } from './legend-fade.ts';
import { asWide, LegendFit } from './legend-fit.ts';

/** What the chart says itself, in a line of its own. */
export interface Note {
  /** What it is about, when its text can change. Default: the text. */
  readonly key?: string | undefined;
  readonly label: string;
  /** A number behind it, which is no news. */
  readonly value?: string | undefined;
}

export interface Notes {
  /** What is missing. It stands in front of the prices. */
  readonly messages: readonly Note[];
  /** What is drawn. It stands under the prices. */
  readonly picture: readonly Note[];
}

/** The first header row from the top of the chart. */
const TOP = 6;

/** Laid out like the row of a module, with one value at most. */
function createRow(): HTMLElement {
  const line = { display: 'flex', flexWrap: 'wrap', gap: '0 8px', fontVariantNumeric: 'tabular-nums' };
  const row = element(
    null,
    'div',
    { ...line, width: 'fit-content', maxWidth: '100%', overflowWrap: 'anywhere' },
    { 'data-part': 'legend-row' },
  );
  for (let i = 0; i < 2; i++) {
    element(row, 'span', {});
  }
  return row;
}

/** The rows of these texts, out of those that are there already. */
function written(rows: HTMLElement[], notes: readonly Note[]): HTMLElement[] {
  notes.forEach(({ label, value = '' }, i) => {
    const [name, number] = (rows[i] ??= createRow()).children as unknown as [HTMLElement, HTMLElement];
    setText(name, label);
    setText(number, value);
  });
  return rows.slice(0, notes.length);
}

/**
 * What stands around the prices: messages, notes, and the rows of modules in the legends of all panes. The rows come with
 * what `legendRows` gives, and a chart without them loads nothing of it.
 */
export class LegendRows {
  private readonly dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'stale'>;
  private readonly legendFit: LegendFit;
  /** Below the prices: the notes, and the rows of the main pane. */
  readonly main = element(null, 'div', { flex: '1 0 100%', minWidth: '0' });
  private readonly before = element(null, 'div', { display: 'contents' });
  private readonly messages: HTMLElement[] = [];
  private readonly picture: HTMLElement[] = [];
  private readonly news: HTMLElement;
  private said: readonly Said[] = []; // the last ones
  private saying = ''; // their text, also when it is no news
  private view: LegendView | null = null;
  private shown: { readonly notes: Notes; readonly panes: readonly PaneRows[]; readonly look: LegendLook } | null =
    null;
  private measured = { key: '', heights: [] as readonly number[], room: 0 };
  private readonly legendFade: LegendFade;

  constructor(dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'stale' | 'view'>) {
    this.dom = dom;
    this.legendFit = new LegendFit(dom);
    this.legendFade = new LegendFade(dom, () => this.view?.line);
    dom.header.prepend(this.before);
    this.news = spokenText(dom.root, { 'aria-live': 'polite' });
  }

  /** CSS pixels from the top of the chart in which a mark lies over an axis. Its labels there would be cut. */
  get covered(): number {
    return this.legendFit.covered;
  }

  /**
   * CSS pixels at the top of each pane that its legend covers. Measured only after a change, because that makes the
   * browser lay out the page in the middle of a frame.
   */
  get heights(): readonly number[] {
    return this.measure().heights;
  }

  /**
   * CSS pixels that the prices, the notes and the line of rows take together at the top of the main pane. Without the
   * messages and what has to be read in any case: the candles must not move because something fails or loads.
   */
  get room(): number {
    return this.measure().room;
  }

  private measure(): Pick<LegendRows['measured'], 'heights' | 'room'> {
    if (!this.shown) {
      return { heights: [], room: 0 };
    }
    const { root, header, legend, stale } = this.dom;
    const { notes, panes, look } = this.shown;
    const places = panes.map(({ top, height }) => [top, height]);
    const text = asWide(JSON.stringify([notes, this.view?.written, legend.textContent, stale.textContent]));
    const key = JSON.stringify([look, places, text, root.style.fontFamily]);
    if (key === this.measured.key) {
      return this.measured;
    }
    const picture = this.picture.slice(0, notes.picture.length);
    const bottom = shownBottom([
      legend,
      stale,
      ...this.messages.slice(0, notes.messages.length),
      ...picture,
      ...(this.view?.main ?? []),
    ]);
    const heights = [bottom && Math.min(panes[0]!.height, header.offsetTop + bottom), ...(this.view?.heights() ?? [])];
    const parts = [legend, ...(this.view ? [this.view.line] : []), ...picture];
    const room = parts.reduce(
      (sum, { offsetHeight, style }) => sum + (style.visibility === 'hidden' ? 0 : offsetHeight),
      0,
    );
    this.measured = { key, heights, room: room && room + TOP };
    return this.measured;
  }

  /** `panes` has the rows of the layers, the main pane first. */
  show(notes: Notes, panes: readonly PaneRows[], look: LegendLook, paint: RowsPaint): void {
    const { header, legend } = this.dom;
    const [first] = panes.flatMap(({ rows }) => rows);
    if (first && !this.view) {
      this.view = first.view.create(this.dom);
      this.view.line.style.opacity = legend.style.opacity;
    }
    if (this.view && !this.view.take(panes, look, paint)) {
      return;
    }
    const messages = written(this.messages, notes.messages);
    const picture = written(this.picture, notes.picture);
    for (const { style } of [...messages, ...picture]) {
      Object.assign(style, { backgroundColor: look.surface, padding: `0 ${PADDING}px` });
    }
    arrange(this.before, messages);
    this.applyLook(look);
    // The view can move rows of a low pane into the main one. The first of its elements is the line, also without rows.
    const hasRows = messages.length + picture.length > 0 || (this.view?.main.length ?? 0) > 1;
    // Without rows the page is as if there were no modules.
    if (!hasRows) {
      this.main.remove();
    } else if (!this.main.parentElement) {
      header.append(this.main);
    }
    if (this.view) {
      this.view.place(this.main, picture);
    } else {
      arrange(this.main, picture);
    }
    const own = [...notes.messages, ...notes.picture].map(({ key, label }) => ({ about: key ?? label, text: label }));
    this.say([...own, ...(this.view?.said ?? [])]);
    // A chart that is nothing but its main pane has the time axis below it, whose labels a mark may cover. Rows of a pane
    // that is too low for them must not look like those of the next one.
    const chart = look.height - TOP;
    const pane = panes[0]!.height - TOP;
    const alone = panes.length < 2 && !hasRows;
    const rooms = alone ? { prices: Math.min(chart, pane + TOP), marks: chart } : { prices: pane, marks: pane };
    const fit = () => this.legendFit.fit(messages, this.main, look, rooms);
    fit();
    if (picture.some((note) => bottomOf([note]) > rooms.prices)) {
      // The prices leave them no room, and among the messages nothing is cut.
      messages.push(...picture);
      arrange(this.before, messages);
      // Once more, because `fit` may have given the header the width of the axis.
      this.applyLook(look);
      fit();
    }
    this.shown = { notes, panes, look };
    this.view?.finish();
  }

  /** What gives way to the candles under it while somebody reads them. */
  fade(crosshair: Crosshair | null, covers: (box: Box) => boolean = () => false): void {
    this.legendFade.show(crosshair, covers, JSON.stringify(this.shown?.look));
  }

  /** The mouse may stand still, and a button that lets it through must not look as if it could be pressed. */
  setInert(inert: boolean): void {
    this.main.inert = inert;
    if (inert) {
      this.view?.hover(null);
    }
  }

  destroy(): void {
    this.view?.destroy();
  }

  /**
   * Tells a screen reader what is missing, or drawn in another way, when a row comes, with the rows that are there
   * already. A label can have a price in it: that must not be read out with every tick, and an old one must not stay.
   */
  private say(all: readonly Said[]): void {
    const text = all.map((each) => each.text).join(', ');
    const isNews = all.some(({ about, note }) => !this.said.some((last) => last.about === about && last.note === note));
    this.said = all;
    this.saying = text;
    const isSame = text === this.news.textContent;
    // Nobody hears of a text that is there already, so for a frame it is not.
    if (isNews && isSame) {
      requestAnimationFrame(() => setText(this.news, this.saying));
    }
    setText(this.news, isNews !== isSame ? text : '');
  }

  private applyLook({ axisWidth, background, surface }: LegendLook): void {
    const { header, legend, stale } = this.dom;
    // What is behind a text needs some room.
    Object.assign(header.style, {
      left: `${LEFT - PADDING}px`,
      right: `${axisWidth + LEFT}px`,
      textShadow: outlined(surface),
    });
    stale.style.textShadow = 'none';
    Object.assign(legend.style, { backgroundColor: background, padding: `0 ${PADDING}px` });
  }
}
