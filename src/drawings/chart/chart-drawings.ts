import { newKey } from '../../new-key.ts';
import type { ModuleChart } from '../../module-types.ts';
import { sameJson } from '../../json.ts';
import type { LastBar } from '../../time/adjusted.ts';
import { placesOf } from '../../time/places.ts';
import type { ChartState, Interval } from '../../types.ts';
import { isAwayOn, isSameStart, startFrom, type DrawingStart, type DrawingStarts } from '../starts.ts';
import { inputsOf } from '../stored-list.ts';
import { checkInputs, takes, timeOf, type AnyTool } from '../tools/define.ts';
import type { DrawingChanges, DrawingPoint, DrawingsLiveOptions, DrawingsNow, StoredDrawing } from '../types.ts';
import { ByHand } from './by-hand.ts';
import { ChangedPrices, type PricesNow } from './changed-prices.ts';
import { dragged, gripAt, type Scene } from './dragged.ts';
import { priceStep, seriesFor, shifted, toTick, withTimes } from './points.ts';
import { History, put, type Change, type Part } from './history.ts';

/** From a drawing to its copy, in CSS pixels. */
const BESIDE = 12;

/** Where the drawings of all symbols are kept. Whoever changes it calls `listChanged`. */
export interface DrawingStore {
  readonly now: readonly StoredDrawing[];
  /** The page has taken them from the trader. */
  readonly isFixed: boolean;
  set(drawings: readonly StoredDrawing[]): void;
  /** What new ones begin with. */
  readonly starts: DrawingStarts;
  /** Null: the page has taken that from the trader. */
  readonly setStarts: ((starts: DrawingStarts) => void) | null;
  /** The trader has changed some of them here. Other charts of the page take it over. */
  share(changes: readonly Change[]): void;
}

export interface ShownInPicture {
  readonly drawing: StoredDrawing;
  readonly tool: AnyTool;
  readonly isSelected: boolean;
  readonly prices: PricesNow;
}

type Chart = Pick<ModuleChart, 'notice' | 'redraw' | 'text' | 'takeSelection' | 'takeInput' | 'focus' | 'reportError'>;

/** `keep`: the tool stays on after a drawing. */
export type DrawingRules = Pick<Required<DrawingsLiveOptions>, 'available' | 'magnet'> & { readonly keep: boolean };

/** The drawings of one chart: which of them it shows, the one that is selected, and the tool that is on. */
export class ChartDrawings {
  /** Of the last picture. Null: there is none of this symbol yet. */
  scene: Scene | null = null;
  /** The last press was that of a finger: handles are larger. */
  finger = false;
  /** With the selection: the trader has picked it, and not only drawn it a moment ago. */
  isChosen = false;
  byHand: ByHand | null = null;
  /** The trader has drawn this one, and its tool wants its settings to open. */
  opensForm: (key: string) => void = () => {};
  private readonly prices = new ChangedPrices();
  private readonly chart: Chart;
  private readonly store: DrawingStore;
  private readonly options: () => DrawingRules;
  private name: string | null = null; // of the symbol, as the page has it
  /** Its id. Null while it is not known. */
  symbolId: string | null = null;
  private interval: Interval | null = null;
  private selected: string | null = null;
  private giveBack = () => {};
  private preview: StoredDrawing | null = null;
  private readonly histories = new Map<string | null, History>(); // by symbol: nobody sees what an undo does to another one
  private current: DrawingsNow = {
    tool: null,
    points: 0,
    selected: null,
    drawings: [],
    canUndo: false,
    canRedo: false,
    allHidden: false,
  };
  private isAllHidden = false;
  /** Drawn here since then, so they are seen. */
  private readonly sinceHidden = new Set<string>();
  private changing = 0;
  private hasSaid = false;
  private readonly listeners = new Set<() => void>();

  constructor(chart: Chart, store: DrawingStore, options: () => DrawingRules) {
    this.chart = chart;
    this.store = store;
    this.options = options;
  }

  get state(): DrawingsNow {
    return this.current;
  }

  get canChange(): boolean {
    return !this.store.isFixed;
  }

  get hasMagnet(): boolean {
    return this.options().magnet;
  }

  watch(listener: () => void): () => void {
    // One of its own for each call, also of the same function.
    const own = () => {
      try {
        listener();
      } catch (cause) {
        this.chart.reportError(cause);
      }
    };
    this.listeners.add(own);
    own();
    return () => void this.listeners.delete(own);
  }

  /** With the times that its points take from others: it can be from before its tool said so. */
  find(key: string): StoredDrawing | undefined {
    const drawing = this.ofSymbol().find((each) => each.key === key);
    const tool = drawing && this.toolOf(drawing);
    return tool?.timeFrom ? { ...drawing!, points: withTimes(drawing!.points, tool) } : drawing;
  }

  /** Not for a stored one with another number of points: the page has had another tool with this `id`. */
  toolOf({ tool, points }: Pick<StoredDrawing, 'tool'> & Partial<StoredDrawing>): AnyTool | undefined {
    const found = this.options().available.find(({ id }) => id === tool);
    return found && points && !takes(found, points.length) ? undefined : found;
  }

  /** The selected one with its tool. */
  get chosen(): readonly [StoredDrawing, AnyTool] | null {
    const drawing = this.find(this.state.selected ?? '');
    const tool = drawing && this.toolOf(drawing);
    return tool ? [drawing, tool] : null;
  }

  /** Without one it is nowhere to be seen. */
  private hasTool(key: string): boolean {
    const drawing = this.find(key);
    return drawing !== undefined && this.toolOf(drawing) !== undefined;
  }

  /** In the order in which they are drawn, the selected one last. That one is seen in any case, or a press on it would point at nothing. */
  shown(): readonly ShownInPicture[] {
    const all = this.ofSymbol().flatMap((stored) => {
      const tool = this.toolOf(stored);
      const isSelected = stored.key === this.selected;
      if (
        !tool ||
        (!isSelected &&
          ((this.isAllHidden && !this.sinceHidden.has(stored.key)) ||
            stored.hidden ||
            (this.interval && isAwayOn(stored, this.interval))))
      ) {
        return [];
      }
      const drawing = this.preview?.key === stored.key ? this.preview : stored;
      return {
        drawing: { ...drawing, inputs: inputsOf(tool, drawing.inputs) },
        tool,
        isSelected,
        prices: this.pricesOf(tool, stored),
      };
    });
    return all.sort((a, b) => Number(a.isSelected) - Number(b.isSelected));
  }

  follow({ symbol, info, interval }: Pick<ChartState, 'symbol' | 'info' | 'interval'>): void {
    this.interval = interval;
    const id = info?.id ?? (symbol === this.name ? this.symbolId : null);
    const isOther = symbol !== this.name || id !== this.symbolId;
    // Its bars and prices are those of the symbol before, until the next picture.
    if (isOther) {
      this.scene = null;
    }
    this.together(() => {
      const isLeft = this.symbolId !== null && id !== this.symbolId;
      this.name = symbol;
      this.symbolId = id;
      if (!isOther) {
        return;
      }
      // Its points are prices of the symbol before. The chart ends it only for another name, and a new datafeed can know another symbol by the same one.
      if (isLeft) {
        this.byHand?.end();
      }
      this.preview = null;
      this.select(null);
    });
    this.byHand?.say(); // the language can be another one
  }

  /** Other bars, from the layer. Not in the middle of that: whoever watches hears of it afterwards. */
  barsChanged(data: Parameters<ChangedPrices['update']>[0]): void {
    if (this.prices.update(data) && this.shownInState() !== this.current.drawings) {
      queueMicrotask(() => this.redraw());
    }
  }

  listChanged(): void {
    this.together(() => {
      // The page has fixed them in the middle of one, and its last point could not be stored.
      if (!this.canChange) {
        this.byHand?.end();
      }
      if (this.selected !== null && !this.hasTool(this.selected)) {
        this.select(null);
      }
    });
  }

  /** The page has opened other settings: nothing of before may get into them. */
  forget(): void {
    this.together(() => this.histories.clear());
  }

  /** `isChosen`: by hand, with a press or out of the list "Several things here". */
  select(key: string | null, isChosen = false): void {
    if (key !== null && !this.hasTool(key)) {
      return;
    }
    this.together(() => {
      const before = this.selected;
      this.isChosen = key !== null && (isChosen || (this.isChosen && key === before));
      this.selected = key;
      if (key === null) {
        this.giveBack();
      } else if (before === null) {
        // Whoever had it hears of it in there, and may take it again.
        this.giveBack = this.chart.takeSelection(() => this.together(() => (this.selected = null)));
      }
    });
  }

  /** What is drawn in the place of the stored one with this key, until null. */
  show(preview: StoredDrawing | null): void {
    this.preview = preview;
    this.chart.redraw();
  }

  /** What a new one of this tool begins with. A limit that would hide it at once is left out. */
  startOf(tool: AnyTool): DrawingStart {
    const { inputs = {}, from, upTo } = this.store.starts[tool.id] ?? {};
    const isRight = (limit: Omit<DrawingStart, 'inputs'>) => !(this.interval && isAwayOn(limit, this.interval));
    return {
      inputs: inputsOf(tool, inputs),
      ...(from && isRight({ from }) && { from }),
      ...(upTo && isRight({ upTo }) && { upTo }),
    };
  }

  /** Whether new ones begin like this one. Null: the trader cannot change that. */
  isStart(key: string): boolean | null {
    const drawing = this.find(key);
    const tool = drawing && this.toolOf(drawing);
    if (!tool || !this.store.setStarts) {
      return null;
    }
    return isSameStart(startFrom(tool, drawing), startFrom(tool, this.store.starts[tool.id] ?? { inputs: {} }));
  }

  useAsStart(key: string): void {
    const drawing = this.find(key);
    const tool = drawing && this.toolOf(drawing);
    if (tool) {
      this.together(() => this.store.setStarts?.({ ...this.store.starts, [tool.id]: startFrom(tool, drawing) }));
    }
  }

  /** `lastBar`: that of now if it is missing. Null: nobody knows it. */
  add(
    tool: AnyTool,
    points: readonly DrawingPoint[],
    { inputs, from, upTo }: DrawingStart = { inputs: checkInputs(tool, {}) },
    lastBar: LastBar | null = this.prices.lastBar(this.symbolId) ?? null,
  ): StoredDrawing {
    if (this.symbolId === null) {
      throw new Error('drawings: the symbol is not known yet');
    }
    const added: StoredDrawing = {
      key: newKey(),
      symbolId: this.symbolId,
      tool: tool.id,
      points: withTimes(points, tool),
      inputs,
      ...(from && { from }),
      ...(upTo && { upTo }),
      ...(lastBar && { lastBar }),
    };
    if (this.isAllHidden) {
      this.sinceHidden.add(added.key);
    }
    this.commit([[added.key, added]]);
    return added;
  }

  /** A little to the right of it and below, selected. Null: it is not there. */
  copy(key: string): StoredDrawing | null {
    const drawing = this.find(key);
    const tool = drawing && this.toolOf(drawing);
    if (!tool) {
      return null;
    }
    const scene = this.scene && { ...this.scene, series: seriesFor(this.scene.series, tool) };
    const grip =
      scene && gripAt(drawing.points, null, { x: 0, y: 0 }, scene, timeOf(tool) === 'none', tool.price === 'none');
    // One without a price is only moved to the side, and would stay where it is if a bar is wider than that.
    const x = grip?.free ? Math.max(BESIDE, scene!.frame.barWidth) : BESIDE;
    const points = grip && dragged(drawing.points, grip, { x, y: BESIDE, shift: false, magnet: 0 }, scene);
    let added!: StoredDrawing;
    this.together(() =>
      this.select((added = this.add(tool, points ?? drawing.points, drawing, drawing.lastBar ?? null)).key),
    );
    return added;
  }

  /** `inputs`: only those that are named. Changes with the same `gesture` are one step of the undo. */
  change(key: string, changes: DrawingChanges, gesture?: object): void {
    const drawing = this.find(key);
    if (!drawing) {
      return;
    }
    const { locked, hidden, from, upTo, ...before } = drawing;
    const {
      points = before.points,
      inputs,
      locked: isLocked = locked,
      hidden: isHidden = hidden,
      from: least = from,
      upTo: most = upTo,
    } = changes;
    const rest = {
      ...(isLocked && { locked: true }),
      ...(isHidden && { hidden: true }),
      ...(least && { from: least }),
      ...(most && { upTo: most }),
    };
    const tool = this.toolOf({ ...drawing, points });
    const after = {
      ...before,
      points: tool ? withTimes(points, tool) : points,
      inputs: { ...before.inputs, ...inputs },
      ...rest,
    };
    this.commit([[key, after]], gesture);
  }

  /** "Keep it as it is": only the bar of then becomes that of now. */
  keepPrices(key: string): void {
    const drawing = this.find(key);
    const lastBar = this.prices.lastBar(this.symbolId);
    if (drawing && lastBar) {
      this.commit([[key, { ...drawing, lastBar }]]);
    }
  }

  /** In front of all others of the symbol, or behind them. */
  moveTo(place: 'front' | 'back', key: string): void {
    const all = this.ofSymbol();
    const drawing = this.find(key);
    if (!drawing || all.at(place === 'front' ? -1 : 0)!.key === key) {
      return;
    }
    this.commit([[key, drawing]], undefined, place === 'front' ? this.store.now.length - 1 : 0);
  }

  remove(key: string): void {
    if (this.find(key)) {
      this.commit([[key, null]]);
    }
  }

  /** But for those that are locked, and those that nobody sees because their tool is missing. */
  removeAll(): void {
    const gone = this.ofSymbol().filter((drawing) => !drawing.locked && this.toolOf(drawing));
    if (gone.length) {
      this.commit(gone.map(({ key }) => [key, null]));
    }
  }

  /** In one step of the undo. Not those that nobody sees because their tool is missing. */
  lockAll(isOn: boolean): void {
    // Only those that change: another chart can have changed the others since, and then an undo would be refused.
    const all = this.ofSymbol().filter((drawing) => this.toolOf(drawing) && Boolean(drawing.locked) !== isOn);
    this.commit(all.map(({ locked: _, ...rest }) => [rest.key, { ...rest, ...(isOn && { locked: true }) }]));
  }

  /** Those that are there now. */
  hideAll(isOn: boolean): void {
    this.together(() => {
      this.isAllHidden = isOn;
      this.sinceHidden.clear();
      if (isOn) {
        this.select(null);
      }
    });
  }

  /** All of a drawing, by bars and by price steps, each point by its own step. Where one would have no place nothing happens. */
  nudge(key: string, bars: number, steps: number, gesture: object): void {
    const { scene } = this;
    const drawing = this.find(key);
    const tool = drawing && this.toolOf(drawing);
    if (!scene || !tool || drawing.locked) {
      return;
    }
    const { frame, places, series } = scene;
    const far = timeOf(tool) === 'none' ? 0 : bars;
    const points = drawing.points.map((point) => {
      const price =
        steps && tool.price !== 'none'
          ? toTick(point.price + steps * priceStep(point.price, frame, series), seriesFor(series, tool).tickSize)
          : point.price;
      return shifted(point, far, price, places, series);
    });
    if ((far || steps) && points.every((point) => point && Number.isFinite(point.price))) {
      this.change(key, { points: points as DrawingPoint[] }, gesture);
    }
  }

  /** Another chart of the page has changed it. It is no step of the undo here. */
  take(changes: readonly Change[]): void {
    if (this.canChange) {
      this.store.set(put(this.store.now, changes));
    }
  }

  /** In the middle of a drawing it takes back its last point. Else it selects what it has changed. */
  go(way: 'undo' | 'redo'): void {
    if (way === 'undo' && this.byHand?.back()) {
      return;
    }
    if (!this.canChange || !this.history[way === 'undo' ? 'canUndo' : 'canRedo']) {
      return;
    }
    this.together(() => {
      const gone = this.history.go(way, this.store.now);
      if (!gone) {
        return this.say('Not undone: changed somewhere else');
      }
      this.say(null);
      this.store.set(put(this.store.now, gone));
      this.store.share(gone);
      const [first] = gone;
      this.select(gone.length === 1 && first!.after ? first!.key : null);
    });
  }

  /** The one that is on goes on, with its points. */
  pick(tool: AnyTool | null): void {
    if (!this.canChange) {
      return;
    }
    if (!tool || tool !== this.byHand?.tool) {
      this.byHand?.end();
      if (tool) {
        this.together(() => this.start(tool));
      }
    }
    if (tool) {
      this.chart.focus();
    }
  }

  redraw(): void {
    this.together(() => {});
  }

  private start(tool: AnyTool): void {
    const own: ByHand = new ByHand(this.chart, tool, {
      scene: (frame) => {
        const { scene } = this;
        if (!scene || !frame) {
          return scene;
        }
        const { series } = scene;
        return { ...scene, frame, places: placesOf(frame.bars, series.interval, series.timezone, series) };
      },
      magnet: () => this.hasMagnet,
      changed: () => this.redraw(),
      done: (points) => {
        this.together(() => {
          if (this.byHand === own) {
            this.byHand = null;
          }
          // Whoever hears of the new one may take it away at once. Then nothing is selected.
          if (points) {
            this.select(this.add(tool, points, this.startOf(tool)).key);
          }
        });
        if (!points) {
          return;
        }
        if (tool.opensForm) {
          return void (this.selected && this.opensForm(this.selected));
        }
        if (this.options().keep) {
          this.pick(tool);
        }
      },
    });
    this.byHand = own;
  }

  private get history(): History {
    let history = this.histories.get(this.symbolId);
    if (!history) {
      this.histories.set(this.symbolId, (history = new History()));
    }
    return history;
  }

  private commit(
    changes: readonly (readonly [key: string, after: StoredDrawing | null])[],
    gesture?: object,
    to?: number,
  ): void {
    let all = this.store.now;
    const step = changes.map(([key, after]): Part => {
      const found = all.findIndex((each) => each.key === key);
      const part = {
        key,
        at: found < 0 ? all.length : found,
        before: all[found] ?? null,
        after,
        ...(to !== undefined && { to }),
      };
      all = put(all, [part]);
      return part;
    });
    // An undo of it would seem to do nothing, and what was undone before would be lost.
    if (to === undefined && step.every(({ before, after }) => sameJson(before, after))) {
      return;
    }
    this.together(() => {
      this.say(null);
      this.store.set(all);
      this.store.share(step);
      this.history.add(step, gesture);
    });
  }

  /** One whose own prices say nothing is right after a split too. */
  private pricesOf(tool: AnyTool, drawing: StoredDrawing): PricesNow {
    return tool.price === 'none' ? 'same' : this.prices.since(drawing);
  }

  private ofSymbol(): readonly StoredDrawing[] {
    return this.store.now.filter(({ symbolId }) => symbolId === this.symbolId);
  }

  /** Why the last undo did nothing, until something else is done. */
  private say(text: 'Not undone: changed somewhere else' | null): void {
    if (text || this.hasSaid) {
      this.chart.notice(text && this.chart.text('Not undone: changed somewhere else'));
    }
    this.hasSaid = text !== null;
  }

  /** Several changes that are heard of once. */
  private together(change: () => void): void {
    this.changing++;
    try {
      change();
    } finally {
      this.changing--;
    }
    if (this.changing) {
      return;
    }
    this.chart.redraw();
    const { byHand, selected, current } = this;
    const drawings = this.shownInState();
    const points = byHand?.draft.set.length ?? 0;
    const { canRedo, canUndo } = this.history;
    const next = {
      tool: byHand?.tool.id ?? null,
      points,
      selected,
      drawings,
      canUndo: this.canChange && (canUndo || points > 0),
      canRedo: this.canChange && canRedo,
      allHidden: this.isAllHidden,
    };
    if (Object.entries(next).every(([name, value]) => value === current[name as keyof DrawingsNow])) {
      return;
    }
    this.current = Object.freeze(next);
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  /** The same list if nothing in it is another one. */
  private shownInState(): DrawingsNow['drawings'] {
    const { drawings } = this.current;
    const next = this.ofSymbol()
      .flatMap((drawing) => {
        const tool = this.toolOf(drawing);
        return tool
          ? Object.freeze({ drawing, name: this.chart.text(tool.name), prices: this.pricesOf(tool, drawing) })
          : [];
      })
      .reverse();
    const isSame =
      next.length === drawings.length &&
      next.every((each, i) =>
        Object.entries(each).every(([name, value]) => value === drawings[i]![name as keyof typeof each]),
      );
    return isSame ? drawings : Object.freeze(next);
  }
}
