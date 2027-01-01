import type { ChartDom } from './chart-dom.ts';

/** CSS pixels from the upper left corner of the chart. */
export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** `byKey`: moved with the keyboard, so nobody points at anything. */
export interface Crosshair {
  readonly x: number;
  readonly y: number;
  readonly byKey?: true;
  /** It comes from another chart. */
  readonly linked?: true;
}

/** While the bar at the pointer is read, and while the pointer is on the text itself. */
const READING = 0.6;
const LOOKING_BELOW = 0.15;
/** Around the text, so that it does not come back between two words. */
const NEAR = 6;

/** How much is left of texts at `boxes` with this crosshair. `covers`: whether there is a candle under one of them. */
export function opacityAt(boxes: readonly Box[], covers: (box: Box) => boolean, crosshair: Crosshair | null): number {
  if (!crosshair || !boxes.some(covers)) {
    return 1;
  }
  const { x, y, byKey } = crosshair;
  const isOn = ({ left, right, top, bottom }: Box) =>
    x >= left - NEAR && x <= right + NEAR && y >= top - NEAR && y <= bottom + NEAR;
  return !byKey && boxes.some(isOn) ? LOOKING_BELOW : READING;
}

/** Takes the prices and the line of indicators back while there are candles under them. What must be seen has a surface. */
export class LegendFade {
  private readonly dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'view'>;
  private readonly line: () => HTMLElement | undefined;
  private measured = { key: '', boxes: [] as readonly Box[] };

  /** `line`: the one with the rows of modules, if there is one. */
  constructor(dom: Pick<ChartDom, 'root' | 'header' | 'legend' | 'view'>, line: () => HTMLElement | undefined) {
    this.dom = dom;
    this.line = line;
  }

  /** `around` says of what else than the texts their places depend. */
  show(crosshair: Crosshair | null, covers: (box: Box) => boolean, around: string): void {
    const opacity = crosshair ? opacityAt(this.boxes(around), covers, crosshair) : 1;
    const text = opacity === 1 ? '' : String(opacity);
    const { legend } = this.dom;
    if (legend.style.opacity === text) {
      return;
    }
    const { matchMedia } = this.dom.view;
    const is = (query: string) => matchMedia(query).matches;
    const stays = is('(prefers-contrast: more)') || is('(forced-colors: active)');
    const transition = is('(prefers-reduced-motion: reduce)') ? '' : 'opacity 150ms';
    for (const part of [legend, this.line()]) {
      if (part) {
        Object.assign(part.style, { transition, opacity: stays ? '' : text });
      }
    }
  }

  /** Of the text as it is drawn. Measured only after a change: digits are all equally wide. */
  private boxes(around: string): readonly Box[] {
    const { root, header, legend } = this.dom;
    const key = [around, root.style.fontFamily, header.textContent!.replace(/\d/g, '0')].join('\n');
    if (key === this.measured.key) {
      return this.measured.boxes;
    }
    const origin = root.getBoundingClientRect();
    // A page can show the chart larger or smaller than it is.
    const scale = root.offsetWidth / origin.width || 1;
    const isShown = (element: Element) => (element.parentElement as HTMLElement).style.visibility !== 'hidden';
    const parts = [
      ...legend.children,
      ...[...(this.line()?.children ?? [])].filter((each) => isShown(each) && each.tagName !== 'BUTTON'),
    ];
    const boxes = parts.flatMap((part) =>
      [...part.getClientRects()]
        .filter(({ width }) => width)
        .map(({ left, right, top, bottom }) => ({
          left: (left - origin.left) * scale,
          right: (right - origin.left) * scale,
          top: (top - origin.top) * scale,
          bottom: (bottom - origin.top) * scale,
        })),
    );
    this.measured = { key, boxes };
    return boxes;
  }
}
