import { arrange, focusedIn, shielded } from '../controls/element.ts';
import { toTick } from '../scale/price-labels.ts';
import type { ChartDom } from './chart-dom.ts';
import { listen } from './listen.ts';
import type { Drawn } from './pane-frame.ts';
import type { PaneElement, PaneSource, Place } from './panes.ts';

type Point = NonNullable<ReturnType<Place>>;

/** Where the elements stand that can be seen, in CSS pixels from the top left of the chart. */
export type Places = ReadonlyMap<PaneElement, Point>;

const LAYER = { position: 'absolute', cursor: 'inherit' };
/** With a place of its own, or a layout rule of the page would move it, and every price with it. */
const CONTAINER = { ...LAYER, left: '0', top: '0', isolation: 'isolate' };
/** The size stays, so that `place` can measure it. Far to the left, for a child that says `visibility: visible`. */
const HIDDEN = { visibility: 'hidden', left: '-100000px' };
/** As wide as its content also near the right edge. `flex` leaves no gap above an inline element such as a button. */
const BOX = { ...LAYER, display: 'flex', width: 'max-content', ...HIDDEN };

/**
 * The elements of all panes, each in a box that is moved. They lie above the canvases and below the legend and the
 * message, and what reaches out of the chart is cut off.
 */
export class PaneElements {
  private readonly dom: Pick<ChartDom, 'root' | 'overlay'>;
  // In the page only while there are elements. The `zIndex` of one counts among them, and not against the legend.
  readonly container = shielded(null, 'div', CONTAINER, { 'data-part': 'elements' });
  private readonly boxes = new Map<PaneElement, HTMLElement>();
  private panes: readonly PaneSource[] = [];
  private inert = false;
  private arranging = false;
  private calls = 0; // of what shows or hides
  private readonly detach: () => void;

  constructor(dom: Pick<ChartDom, 'root' | 'overlay'>) {
    this.dom = dom;
    // A browser scrolls to what gets the focus, also if it is cut off.
    this.detach = listen(dom.root, { scroll: () => Object.assign(dom.root, { scrollTop: 0, scrollLeft: 0 }) });
  }

  /** Puts them into the page, hidden until they have a place. */
  set(panes: readonly PaneSource[]): void {
    this.panes = panes;
    // The focus and an element that enters or leaves the page run code, and that may change the modules. The newest list
    // wins.
    if (this.arranging) {
      return;
    }
    this.arranging = true;
    try {
      for (let done: readonly PaneSource[] | undefined; done !== this.panes;) {
        done = this.panes;
        const all = done.flatMap(({ elements = [] }) => elements);
        // One that is added twice can only stand in one place, the later one.
        this.arrange([...new Map(all.map((each) => [each.element, each])).values()]);
      }
    } finally {
      this.arranging = false;
    }
  }

  /** Asks every `place`. Foreign code, so it writes nothing. */
  ask({ layout, panes, frames }: Drawn, crosshair: Point | null, tick: number): Places {
    const places = new Map<PaneElement, Point>();
    this.panes.forEach(({ key, elements = [] }, i) => {
      // A pane that was changed since it was drawn is another object, with the same key.
      const drawn = i && panes.findIndex((pane) => pane.key === key);
      const frame = frames[drawn];
      if (!frame?.height) {
        return;
      }
      const { top } = layout.panes[drawn]!;
      const y = crosshair ? crosshair.y - top : -1;
      const value = y >= 0 && y < frame.height ? frame.value(y) : NaN;
      // Between two ticks there is no price.
      const at = Number.isNaN(value) ? null : Object.freeze({ y, value: i ? value : toTick(value, tick) });
      for (const each of elements) {
        const { x, y } = each.place(frame, at) ?? { x: NaN, y: NaN };
        if (Number.isFinite(x) && Number.isFinite(y)) {
          places.set(each, { x, y: top + y });
        }
      }
    });
    return places;
  }

  /** On whole pixels of the screen, or their texts would be blurred. */
  show(places: Places, dpr: number): void {
    const call = ++this.calls;
    const focused = focusedIn(this.dom.root);
    const pixels = (length: number) => `${Math.round(length * dpr) / dpr}px`;
    let last: HTMLElement | undefined;
    for (const [each, box] of this.boxes) {
      const point = places.get(each);
      // Never with a transform: then the `zIndex` of an element would not count against the others.
      if (point) {
        Object.assign(box.style, { visibility: 'inherit', left: pixels(point.x), top: pixels(point.y) });
      } else if (box.contains(focused)) {
        last = box;
      } else {
        Object.assign(box.style, HIDDEN);
      }
    }
    if (!last) {
      return;
    }
    // Before it is hidden, or the focus would be nowhere. Runs code of the page, and then it can have a place again.
    this.dom.root.focus({ preventScroll: true });
    if (call === this.calls) {
      Object.assign(last.style, HIDDEN);
    }
  }

  hide(): void {
    this.show(new Map(), 1);
  }

  /** `data-with-input` is for a button of the input itself, one that ends it for example. It goes on getting presses. */
  setInert(inert: boolean): void {
    this.inert = inert;
    for (const [{ element }, box] of this.boxes) {
      box.inert = inert && !element.matches('[data-with-input]');
    }
  }

  destroy(): void {
    this.detach();
  }

  private arrange(elements: readonly PaneElement[]): void {
    const { root, overlay } = this.dom;
    const { boxes, container, panes } = this;
    const gone = [...boxes].filter(([each]) => !elements.includes(each));
    const focused = focusedIn(root);
    if (gone.some(([, box]) => box.contains(focused))) {
      root.focus({ preventScroll: true });
    }
    for (const [each] of gone) {
      boxes.delete(each);
    }
    for (const each of elements) {
      // The page may have taken it back meanwhile, and put it somewhere else.
      if (this.panes !== panes) {
        return;
      }
      const box = boxes.get(each) ?? shielded(null, 'div', BOX);
      boxes.set(each, box);
      if (each.element.parentNode !== box) {
        box.append(each.element);
      }
    }
    this.setInert(this.inert);
    arrange(
      container,
      elements.map((each) => boxes.get(each)!),
    );
    if (!elements.length) {
      container.remove();
    } else if (!container.parentNode) {
      overlay.canvas.after(container);
    }
  }
}
