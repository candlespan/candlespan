import { LINE } from '../controls/element.ts';
import { bottomOf, type LegendLook } from '../controls/legend-view.ts';
import type { ChartDom } from './chart-dom.ts';

/**
 * The text that stands for all that are as wide, so that a price that ticks changes nothing: all digits are equally wide,
 * and so are the signs of a price above and below the open.
 */
export const asWide = (text: string) => text.replace(/\d/g, '0').replaceAll('\u25bc', '\u25b2');

const rightOf = (element: HTMLElement) => element.offsetLeft + element.offsetWidth;

/**
 * Where the prices end, in CSS pixels from the left of a chart of this width.
 * Measured word by word, because the spaces at the end of a line would count too.
 */
function pricesEnd({ root, legend }: Pick<ChartDom, 'root' | 'legend'>, width: number): number {
  const prices = legend.querySelector('[data-part=prices]');
  if (!prices?.textContent) {
    return 0;
  }
  const range = document.createRange();
  const ends: number[] = [];
  // The numbers have elements of their own.
  for (const walker = document.createTreeWalker(prices, NodeFilter.SHOW_TEXT); walker.nextNode();) {
    const text = walker.currentNode as Text;
    for (const { 0: word, index } of text.data.matchAll(/[^ ]+/g)) {
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      ends.push(range.getBoundingClientRect().right);
    }
  }
  const rect = root.getBoundingClientRect();
  // A page can show the chart larger or smaller than it is. At scale(0) nothing can be measured, so nothing is said to fit.
  return rect.width ? ((Math.max(...ends) - rect.left) * width) / rect.width : Infinity;
}

/** Heights in CSS pixels from the top of the header. */
export interface Rooms {
  prices: number; // also for the rows of modules
  marks: number;
}

/**
 * Fits the header into the room it has. A chart with room for everything looks as if this did nothing.
 * Otherwise the mark that the prices are not live and the messages go first and are never cut, as long as the chart
 * itself has a place for them, if need be over an axis. The prices keep whole lines only: a number that has lost some
 * digits, or a part of them, can be read as another one.
 */
export class LegendFit {
  /** CSS pixels from the top of the chart in which a mark lies over an axis. */
  covered = 0;
  private readonly dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'stale'>;
  private roomy = ''; // the last header that would also fit with other digits

  constructor(dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'stale'>) {
    this.dom = dom;
  }

  /** `rows` is the box below the prices. */
  fit(messages: readonly HTMLElement[], rows: HTMLElement, look: LegendLook, rooms: Rooms): void {
    const { root, header, legend, stale } = this.dom;
    const text = asWide(header.textContent!);
    const elements = header.getElementsByTagName('*').length;
    const key = JSON.stringify([look, rooms, text, elements, messages.length, root.style.fontFamily]);
    // Measuring makes the browser lay out the page in the middle of a frame, for every price of a live chart.
    if (key === this.roomy) {
      return;
    }
    this.roomy = '';

    // Measured without what the last call did.
    const besideAxis = [legend, rows];
    for (const { style } of besideAxis) {
      Object.assign(style, { maxWidth: '', marginRight: '' });
    }
    for (const { style } of [header, legend]) {
      Object.assign(style, { maxHeight: '', overflowY: '' });
    }
    header.style.backgroundColor = '';
    stale.style.order = messages.length ? '-1' : '';
    legend.style.flexBasis = messages.length ? '100%' : '';

    const marks = stale.textContent ? [stale, ...messages] : messages;
    const isTight = marks.some((mark) => mark.offsetHeight > LINE || rightOf(mark) > header.clientWidth);
    if (isTight) {
      // The marks get the whole width of the chart, and the rest stays where it was.
      header.style.right = header.style.left;
      stale.style.order = '-1';
      legend.style.flexBasis = '100%';
      const beside = { maxWidth: `calc(100% - ${look.axisWidth}px)`, marginRight: `${look.axisWidth}px` };
      for (const { style } of besideAxis) {
        Object.assign(style, beside);
      }
    }
    if (stale.textContent && bottomOf([stale]) > rooms.prices) {
      stale.style.order = '-1';
    }
    // Alone then, over everything that is drawn there: the axis, and what is below the pane.
    if (bottomOf(marks) > rooms.marks) {
      Object.assign(header.style, { right: header.style.left, backgroundColor: 'inherit' });
    }

    const height = Math.max(0, rooms.prices, bottomOf(marks));
    const isWide = header.offsetLeft + legend.offsetLeft + legend.scrollWidth > look.plot;
    // As wide as its longest word otherwise, and so would be what is behind the text.
    if (isWide) {
      legend.style.maxWidth ||= '100%';
    }
    // That word can be the symbol, and then the prices may still fit below it. Half a pixel for rounding.
    const isCut = isWide && pricesEnd(this.dom, look.width) > look.plot + 0.5;
    // The first line of a legend that is too narrow for a price has no price.
    const most = isCut ? Number(look.hasAbout) : Infinity;
    const lines = Math.min(most, Math.max(0, Math.floor((height - legend.offsetTop) / LINE)));
    if (legend.offsetHeight > lines * LINE) {
      Object.assign(legend.style, { maxHeight: `${lines * LINE}px`, overflowY: 'clip' });
    }
    if (header.offsetHeight > height) {
      Object.assign(header.style, { maxHeight: `${height}px`, overflowY: 'clip' });
    }

    const over = marks.filter(
      (mark) => header.offsetLeft + rightOf(mark) > look.plot || bottomOf([mark]) > rooms.prices,
    );
    this.covered = over.length ? header.offsetTop + bottomOf(over) : 0;

    // Wider digits wrap the prices into two more lines at most, and a row into one. No letter is wider than a line is high.
    const spare = (2 + rows.querySelectorAll('[data-part=legend-row]').length) * LINE;
    const longest = Math.max(...legend.textContent!.split(' ').map((word) => word.length)) * LINE;
    const isRoomy = header.offsetHeight + spare <= rooms.prices && header.offsetLeft + longest <= look.plot;
    // What a mark behind the prices covers depends on their digits. Such prices do not tick, only the crosshair moves.
    if (isRoomy && !isTight && !isWide && !stale.textContent) {
      this.roomy = key;
    }
  }
}
