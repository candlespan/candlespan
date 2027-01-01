import { isOfInputMethod } from '../controls/input-method.ts';
import type { InputChart } from '../module-types.ts';

/** Of every chart on the page that has an input: the root, and what is around it. */
const charts = new WeakMap<EventTarget, Around>();

const isExpanded = (part: Element) => part.isConnected && part.matches('[aria-expanded=true]');

/** Whether a field in there has the focus, also one inside of open shadow roots. */
function hasField(part: HTMLElement): boolean {
  let focused = (part.getRootNode() as Document | ShadowRoot).activeElement;
  if (!part.contains(focused)) {
    return false;
  }
  while (focused?.shadowRoot?.activeElement) {
    focused = focused.shadowRoot.activeElement;
  }
  return Boolean(focused?.matches('input, textarea, select') || (focused as HTMLElement | null)?.isContentEditable);
}

/** The page around a chart while a module has its input: who has an Escape first, and which press was for a menu or a field. */
export class Around {
  private readonly chart: Pick<InputChart, 'root' | 'beside' | 'escape'>;
  private readonly beside: readonly HTMLElement[];
  private readonly gone = new AbortController();
  private before: readonly Element[] = []; // expanded since before the input, until the first press
  private open: readonly Element[] = []; // what was expanded when the pointer went down
  private wasInField = false;

  constructor(chart: Pick<InputChart, 'root' | 'beside' | 'escape'>) {
    this.chart = chart;
    this.beside = chart.beside();
    const { signal } = this.gone;
    for (const part of [chart.root, ...this.beside]) {
      charts.set(part, this);
    }
    for (const part of this.beside) {
      part.addEventListener('keydown', (event) => this.back(event), { signal });
    }
    // Before any menu hears of it that opens from now on, and closes.
    addEventListener('pointerdown', () => this.note(), { capture: true, signal });
    // One that is open already hears of it first. Not at once: the menu whose item has started the input closes with that click.
    setTimeout(() => (this.before = this.expanded()));
    addEventListener('keyup', () => (this.before = this.before.filter(isExpanded)), { signal });
  }

  /** Whether this Escape is for what is open around the chart, or for another chart with an input. */
  leaves(event: Event): boolean {
    const first = event.composedPath().find((each) => charts.has(each));
    return first !== undefined && first !== this.chart.root;
  }

  /** Whether the press that goes down now has closed a menu or left a field. Then the chart has the focus, and the next one counts. */
  spent(): boolean {
    const isSpent = this.wasInField || !this.open.every(isExpanded);
    if (isSpent) {
      this.chart.root.focus({ preventScroll: true });
    }
    return isSpent;
  }

  end(): void {
    this.gone.abort();
    for (const part of [this.chart.root, ...this.beside]) {
      if (charts.get(part) === this) {
        charts.delete(part);
      }
    }
  }

  /** An Escape that nobody there has used. */
  private back(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || isOfInputMethod(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      this.chart.escape();
    }
  }

  private note(): void {
    this.open = [...this.before, ...this.expanded()];
    this.before = [];
    this.wasInField = this.beside.some(hasField);
  }

  private expanded(): Element[] {
    return this.beside.flatMap((part) => [...part.querySelectorAll('[aria-expanded=true]')]);
  }
}
