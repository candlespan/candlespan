import { HitGesture } from '../../../src/chart/hit-gesture.ts';
import { pointInPane, type Point } from '../../../src/chart/hits.ts';
import type { Drawn } from '../../../src/chart/pane-frame.ts';
import { TakenInputs } from '../../../src/chart/taken-inputs.ts';
import type { AttachedModule } from '../../../src/host/attached-module.ts';
import { drawings, trendLine, type AnyTool, type DrawingsApi, type DrawingsOptions } from '../../../src/drawings.ts';
import type { InputRules, ModuleEntry, Painter } from '../../../src/module-types.ts';
import type { SymbolInfo, TradingHours } from '../../../src/types.ts';
import type { Saved } from '../../../src/host/kept-settings.ts';
import { fakeDocument, type FakeElement } from '../fake-element.ts';
import { FakeChart } from '../fake-module.ts';
import { drawnOf, type FrameOptions } from './frames.ts';

// The rules listen to the window, and what they do with that is in the browser tests.
globalThis.addEventListener ??= () => {};
globalThis.document ??= fakeDocument as unknown as Document;

const info: SymbolInfo = { id: 'ACME', name: 'Acme', tickSize: 0.01, timezone: 'UTC', intervals: ['1h', '1D'] };

interface PaintedLine {
  readonly points: readonly number[];
  readonly width: number;
  readonly color: string;
}

/** A chart with the module, and a pointer that goes the way of the real one: through the input that was taken, or through the hits. */
export class DrawingChart extends FakeChart {
  /** What the last frame has painted. */
  lines: readonly PaintedLine[] = [];
  fills: readonly (readonly [upper: readonly number[], lower: readonly number[]])[] = [];
  texts: readonly (readonly [text: string, x: number, y: number])[] = [];
  history = 0;
  isComplete = false; // no older bars are left
  hours: TradingHours | undefined; // of the symbol
  private drawn: Drawn;
  private options: FrameOptions;
  private readonly inputs: TakenInputs;
  private readonly hits: HitGesture;
  private owner: Pick<HitGesture, 'press' | 'drag' | 'move' | 'release'> | null = null;

  constructor(
    options: Partial<DrawingsOptions> = {},
    module: ModuleEntry = drawings({ available: [trendLine], controls: false, magnet: false, ...options }),
    ...others: ModuleEntry[]
  ) {
    super();
    this.options = {};
    this.drawn = drawnOf();
    this.inputs = new TakenInputs({
      input: {
        root: { focus() {} } as unknown as HTMLElement,
        beside: () => [],
        escape: () => this.inputs.cancel('escape'),
        frame: () => this.drawn.frames[0]!,
        at: (point, touch) => pointInPane(this.drawn, 0, point, touch),
        hold() {},
        repaint() {},
      },
      clear: () => {
        this.hits.cancel('taken');
        this.selection.lose();
      },
      changed() {},
      isClosed: () => false,
      after: () => () => {},
    });
    this.hits = new HitGesture({
      drawn: () => this.drawn,
      hold() {},
      dragged() {},
      watch: () => () => {},
      choose: () => void this.lists++,
      ask: (at) => 'hit' in at && !!at.hit.menu?.(at.at),
      hasMenus: () => false,
    });
    this.state.set({ ...this.state.current, symbol: 'ACME', info, interval: '1h' });
    this.modules = [module, ...others];
    this.host.set(this.modules);
    this.paint();
  }

  readonly modules: readonly ModuleEntry[];
  lists = 0; // how often the list "Several things here" would have opened

  get api(): DrawingsApi<AnyTool> {
    return this.host.apis.drawings as DrawingsApi<AnyTool>;
  }

  override takeInput = (rules: InputRules, module: AttachedModule) => this.inputs.take(rules, module);

  /** One frame. What is missing is as in the last one. */
  paint(options: FrameOptions = {}): void {
    this.options = { ...this.options, ...options };
    const { interval = '1h' } = this.options;
    const { panes } = this.host;
    this.drawn = { ...drawnOf(this.options), panes, layers: panes.map(({ layers }) => layers) };
    const frame = this.drawn.frames[0]!;
    const lines: PaintedLine[] = [];
    const fills: DrawingChart['fills'][number][] = [];
    const texts: DrawingChart['texts'][number][] = [];
    const painter: Painter = {
      line: (points, width, color) => void lines.push({ points: Array.from(points), width, color }),
      fill: (upper, lower) => void fills.push([Array.from(upper), Array.from(lower)]),
      text: (x, y, text) => void texts.push([text, x, y]),
      rect() {},
      axisLabel() {},
    };
    const { layers } = panes[0]!;
    for (const layer of layers) {
      layer.update?.({
        bars: frame.bars,
        symbol: { ...info, hours: this.hours },
        complete: this.isComplete,
        interval,
        waited: 0,
      });
    }
    for (const isBelow of [true, false]) {
      for (const layer of layers) {
        if ((layer.order === 'below') === isBelow) {
          layer.draw(painter, frame);
        }
      }
    }
    this.history = Math.max(0, ...layers.map(({ history = 0 }) => history));
    Object.assign(this, { lines, fills, texts });
  }

  over(x: number, y: number): void {
    this.inputs.gesture?.over({ x, y });
    this.paint();
  }

  /** The mouse is out of the plot. */
  leave(): void {
    this.inputs.gesture?.over(null);
    this.paint();
  }

  /** Where the module holds the crosshair, undefined while it is at the pointer. */
  get cross(): { readonly x: number; readonly y: number } | null | undefined {
    return this.inputs.gesture?.crossOn(this.drawn.frames[0]!);
  }

  press(x: number, y: number, touch = false): void {
    this.owner = this.inputs.gesture ?? this.hits;
    this.owner.press({ x, y }, touch);
  }

  /** Whether the chart would move. */
  drag(...to: [x: number, y: number, keys?: Point['keys']][]): boolean {
    const isTaken = this.owner!.drag();
    for (const [x, y, keys] of to) {
      if (isTaken) {
        this.owner!.move({ x, y, ...(keys && { keys }) });
      }
      this.paint();
    }
    return !isTaken;
  }

  release(x: number, y: number): void {
    this.owner!.release({ x, y });
    this.paint();
  }

  click(x: number, y: number, touch = false): void {
    this.press(x, y, touch);
    this.release(x, y);
  }

  /** From the first place to the last one, the pointer up there. */
  pull(from: [number, number], ...to: [number, number][]): void {
    this.press(...from);
    this.drag(...to);
    this.release(...to.at(-1)!);
  }

  cancel(reason: 'escape' | 'pointer' | 'interval'): void {
    if (this.inputs.gesture) {
      this.inputs.cancel(reason);
    } else {
      this.hits.cancel(reason);
    }
    this.paint();
  }

  /** Whether somebody has taken it. */
  key(key: string, changes: Partial<KeyboardEvent> = {}): boolean {
    const isTaken = this.keys.take({ key, ctrlKey: false, metaKey: false, altKey: false, ...changes } as KeyboardEvent);
    this.paint();
    return isTaken;
  }

  pick(tool: string | null): void {
    this.api.use(tool);
    this.paint();
  }

  /** The text of an element in the plot, null while it is hidden. */
  note(part: string): string | null {
    const withChildren = (element: FakeElement): readonly FakeElement[] => [
      element,
      ...element.children.flatMap(withChildren),
    ];
    const beside = this.host.elements.over.map((element) => ({ element, place: () => ({ x: 0, y: 0 }) }));
    for (const { element, place } of [...beside, ...(this.host.panes[0]!.elements ?? [])]) {
      const found = withChildren(element as unknown as FakeElement).find(
        (each) => each.attributes['data-part'] === part,
      );
      if (found) {
        return (
          place(this.drawn.frames[0]!, null) &&
          withChildren(found)
            .map(({ textContent }) => textContent)
            .join('')
        );
      }
    }
    throw new Error(`There is no element "${part}"`);
  }

  /** What the module says above the prices. */
  get said(): string | undefined {
    return this.host.notices.at(-1);
  }

  get isTaken(): boolean {
    return this.inputs.gesture !== null;
  }

  /** What a trader has set, as `onSave` gets it. */
  get saved(): Saved {
    return this.host.kept.saved;
  }
}
