import { partOf, type KeptEvents, type Values } from '../host/kept-settings.ts';
import { isKeyed } from '../keyed.ts';
import type { SavedChart } from '../module-apis.ts';
import type { Home } from '../settings-types.ts';
import { because } from '../tell-page.ts';
import type { IsNewChart } from '../whole-types.ts';
import { ChartError, type ChartOptions } from '../types.ts';

type OnSave = NonNullable<ChartOptions['onSave']>;

/** An `onSave` that sets something each time never ends. */
const MAX_CALLS = 100;
const ENDLESS = '"onSave" changes a setting every time it is called, and is not called for the last change';

export interface SavingChart {
  /** The newest text, the same object until something changes. */
  saved(): SavedChart;
  onSave(): ChartOptions['onSave'];
  failed(error: ChartError): void;
  /** The chart is gone, and nobody has taken its last text. `before`: what that one was made from. */
  untold(before: SavedChart): void;
}

/** `text` with the lists with keys of `counted`, where it has none yet. */
function withLists(text: SavedChart, home: Home, module: string, counted: Values): SavedChart {
  const modules = partOf(text, home);
  const values = partOf(modules, module);
  const missing = Object.entries(counted).filter(([key, value]) => isKeyed(value) && !Object.hasOwn(values, key));
  return missing.length
    ? { ...text, [home]: { ...modules, [module]: { ...Object.fromEntries(missing), ...values } } }
    : text;
}

/** Tells the page what a trader has changed: all of it, and the text that this was made from. */
export class SaveReports implements KeptEvents {
  private taken: SavedChart | undefined; // what `onSave` gets right now, `before` after it
  private refused: { text: SavedChart; by: ChartOptions['onSave'] } | undefined;
  private state: 'starting' | 'open' | 'closing' | 'closed' = 'starting';
  private telling = false;
  /** Of modules, the newest last. That one is told in place of the page. */
  private keepers: readonly { readonly onSave: OnSave; readonly isNew: IsNewChart }[] = [];

  /** `before`: the text of the start, or what that one was made from, if a chart before this one could not tell it. */
  constructor(
    private readonly chart: SavingChart,
    private before: SavedChart,
  ) {}

  /** createChart is about to return. What nobody has heard of until now is told in a microtask, when the page has the chart. */
  start(): void {
    this.state = 'open';
    queueMicrotask(() => this.changed());
  }

  /**
   * A list that is stored for the first time was made from the one that counted until now. Without that one in `before`,
   * what was removed from it would look like something that was never there.
   */
  changing(home: Home, module: string, counted: Values): void {
    this.before = withLists(this.before, home, module, counted);
    this.taken &&= withLists(this.taken, home, module, counted);
  }

  /** After every change by the trader, and after the page has given another `onSave`. */
  changed(): void {
    if (this.telling || this.state === 'starting' || this.state === 'closed') {
      return;
    }
    this.telling = true;
    for (let calls = 0; this.isWaiting(); calls++) {
      if (calls < MAX_CALLS) {
        this.tell();
      } else {
        this.refuse(this.chart.saved(), this.onSave(), new Error(ENDLESS));
      }
    }
    this.telling = false;
    if (this.state !== 'closing') {
      return;
    }
    this.state = 'closed';
    if (this.chart.saved() !== this.before) {
      this.chart.untold(this.before);
    }
  }

  /** From now on this one gets what the page would get. Returns its end: then it is the one before it, or the page again. */
  keep(onSave: OnSave, isNew: IsNewChart = () => undefined): () => void {
    const own = { onSave, isNew };
    this.keepers = [...this.keepers, own];
    this.changed();
    return () => {
      this.keepers = this.keepers.filter((each) => each !== own);
      this.changed();
    };
  }

  /** Of the module that is told. */
  get isNew(): IsNewChart | undefined {
    return this.keepers.at(-1)?.isNew;
  }

  /** Another text was opened. To be called before a module hears of it. */
  opened(): void {
    this.before = this.chart.saved();
    this.taken = undefined;
  }

  /** The chart is gone. What nobody has taken yet is told once more. After it nothing. */
  close(): void {
    if (this.state !== 'open') {
      return;
    }
    this.state = 'closing';
    this.refused = undefined;
    this.changed();
  }

  private onSave = (): ChartOptions['onSave'] => this.keepers.at(-1)?.onSave ?? this.chart.onSave();

  private isWaiting(): boolean {
    const [text, by] = [this.chart.saved(), this.onSave()];
    return Boolean(by) && text !== this.before && !(text === this.refused?.text && by === this.refused.by);
  }

  /** This text is not tried again before the next change. */
  private refuse(text: SavedChart, by: ChartOptions['onSave'], why: Error): void {
    this.refused = { text, by };
    this.chart.failed(new ChartError('save-failed', why.message, { cause: why.cause }));
  }

  private tell(): void {
    const [text, onSave] = [this.chart.saved(), this.onSave()!];
    this.taken = text;
    try {
      onSave(text, this.before);
      // Undefined: it has opened another text.
      this.before = this.taken ?? this.before;
    } catch (cause) {
      this.refuse(text, onSave, because('"onSave" threw', cause));
    }
    this.taken = undefined;
  }
}
