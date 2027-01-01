import type { ReadColor } from '../../controls/contrast.ts';
import type { ContextItem, Frame, Hit, Layer, ModuleChart, Painter, PointerAt } from '../../module-types.ts';
import { reasonOf } from '../../reason-of.ts';
import { weekFromSunday } from '../../time/hours.ts';
import { placesOf, type Places } from '../../time/places.ts';
import { handlesOf, type AnyTool, type DrawingInputValues, type Px, type TextShape } from '../tools/define.ts';
import type { StoredDrawing } from '../types.ts';
import { WARNING } from './changed-prices.ts';
import type { ChartDrawings, ShownInPicture } from './chart-drawings.ts';
import { clearColors } from './color.ts';
import type { Scene } from './dragged.ts';
import { pointsOf } from './draft.ts';
import { isInside } from './geometry.ts';
import { holdDrawing } from './hold.ts';
import { needsOlder, placed, startsBefore, type Placed } from './placed.ts';
import type { Series } from './points.ts';
import { textHit } from './text-hit.ts';
import { titleOf, type Words } from './words.ts';
import { grabbed, paintFill, paintHandles, paintStroke } from './strokes.ts';

/** So many pages of older bars the chart loads for a line that starts before them. */
const PAGES = 5;

interface InPicture extends ShownInPicture {
  readonly at: Placed;
}

/** A drawing, also one that is not finished. */
interface ToPaint {
  /** Where it says that the prices have changed. */
  readonly old?: Px | null;
  readonly inputs: DrawingInputValues;
  readonly at: Placed;
  readonly handles: Placed['points'];
  /** Of a selected one that can only be moved as a whole. */
  readonly ends?: Placed['points'];
}

const BESIDE = 18;
/** How much wider than the line the mark at its end is, in CSS pixels. */
const END = 5;

/** Below the middle of what is seen between its points, or above it at the bottom. Null: nothing of that is seen. */
function besideIt(points: readonly Px[], { width, height }: Frame): Px | null {
  const [[x0, y0], [x1, y1]] = [points[0]!, points.at(-1)!];
  const [from, to] = [Math.max(0, Math.min(x0, x1)), Math.min(width, Math.max(x0, x1))];
  if (from > to) {
    return null;
  }
  const x = (from + to) / 2;
  const y = x0 === x1 ? (y0 + y1) / 2 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  if (y < 0 || y > height) {
    return null;
  }
  return [x, y + (y + 2 * BESIDE > height ? -BESIDE : BESIDE)];
}

/** All drawings of the chart, and the one that is being drawn. They ask for no range: one at 0 would press the candles flat. */
export class DrawingLayer implements Layer {
  private readonly drawings: ChartDrawings;
  private readonly chart: Words & Pick<ModuleChart, 'reportError'> & { items(key: string): readonly ContextItem[] };
  private readonly words: Words;
  private readonly clear: ReturnType<typeof clearColors>;
  private series: Series | null = null;
  private places: Places | null = null;
  private picture: readonly InPicture[] = []; // the front one last
  private painted: readonly ToPaint[] = [];
  private from = 0; // the first visible bar
  private pages = { of: '', first: NaN, count: 0 }; // that were loaded for a start that is missing
  private waiting: readonly string[] = []; // keys of those that start before all bars, in the last picture
  private readonly failed = new Set<AnyTool>();
  private readonly isOnText = textHit();

  constructor(drawings: ChartDrawings, chart: DrawingLayer['chart'], read?: ReadColor) {
    this.drawings = drawings;
    this.chart = chart;
    // Without the others, because a tool gets it.
    this.words = { text: chart.text, format: chart.format, percent: chart.percent, number: chart.number };
    this.clear = clearColors(read);
  }

  /** The insides, below the candles. The chart draws it before the lines, so it looks first where everything stands. */
  readonly below: Layer = {
    order: 'below',
    draw: (painter, frame) => {
      this.look(frame);
      for (const { at } of this.painted) {
        for (const fill of at.fills) {
          paintFill(painter, fill, this.clear(fill.color, frame.theme));
        }
      }
    },
  };

  /** After `draw` of the same frame. */
  get history(): number {
    const first = this.drawings.scene?.frame.bars[0]?.time;
    if (first === undefined || !this.waiting.length) {
      return 0;
    }
    if (first !== this.pages.first) {
      this.pages = { ...this.pages, first, count: this.pages.count + 1 };
    }
    return this.pages.count > PAGES ? 0 : this.from + 1;
  }

  needsBefore(time: number): boolean {
    return (
      !!this.drawings.byHand || this.drawings.shown().some(({ drawing, tool }) => startsBefore(time, drawing, tool))
    );
  }

  /** Their keys: they are not shown because they start before all bars that were loaded for them. */
  get missing(): readonly string[] {
    return this.series?.complete || this.pages.count > PAGES ? this.waiting : [];
  }

  /** A line can end there. */
  future(index: number): number {
    return this.places!.timeOf(index)!;
  }

  update(data: Parameters<NonNullable<Layer['update']>>[0]): void {
    const {
      bars,
      complete,
      symbol: { id, timezone, tickSize, hours },
      interval,
    } = data;
    this.drawings.barsChanged(data);
    this.series = { interval, timezone, tickSize, complete, fromSunday: weekFromSunday(hours) };
    this.places = placesOf(bars, interval, timezone, this.series);
    const of = `${id} ${interval}`;
    if (of !== this.pages.of) {
      this.pages = { of, first: NaN, count: 0 };
    }
  }

  draw(painter: Painter, { theme }: Frame): void {
    const changed = this.words.text('Prices have changed');
    for (const { inputs, at, handles, ends = [], old } of this.painted) {
      for (const stroke of at.strokes) {
        paintStroke(painter, stroke, this.clear(stroke.color, theme), at.approximate);
      }
      const says: readonly TextShape[] = old ? [{ text: changed, at: old, color: WARNING, align: 'center' }] : [];
      for (const {
        text,
        at: [x, y],
        color,
        align,
        size,
      } of [...at.texts, ...says]) {
        painter.text(x, y, text, { color: this.clear(color, theme), align, size, background: theme.background });
      }
      const line = typeof inputs.color === 'string' ? this.clear(inputs.color, theme) : theme.text;
      paintHandles(painter, handles, { line, background: theme.background }, this.drawings.finger);
      for (const [x, y] of ends) {
        // Without the hole of a handle: it cannot be dragged.
        painter.line([x, y, x, y], END + Number(inputs.width ?? 0), line);
      }
    }
  }

  hit(at: PointerAt): readonly Hit[] {
    const { scene } = this.drawings;
    if (!scene) {
      return []; // the picture is still that of the symbol before
    }
    return [...this.picture].reverse().flatMap((each) => {
      const found = grabbed(each.at.strokes, each.isSelected ? each.at.handles : [], at);
      if (found && found.handle !== null) {
        return this.hitOf(each, found);
      }
      // It covers what lies below it, such as an order, which must not be taken for the drawing.
      const { fontFamily } = scene.frame.theme;
      if (each.at.texts.some((text) => this.isOnText(text, fontFamily, at.x, at.y))) {
        return this.hitOf(each, { distance: 0, handle: null });
      }
      if (found) {
        return this.hitOf(each, found);
      }
      const isIn = each.at.fills.some(({ fill }) => isInside(fill, at.x, at.y));
      // It only selects, so that a drag in it moves the chart.
      return isIn
        ? { ...this.hitOf(each, { distance: 0, handle: null }), inside: true, cursor: 'pointer', drag: undefined }
        : [];
    });
  }

  private look(frame: Frame): void {
    const { drawings } = this;
    const series = this.series!;
    const scene: Scene = { frame, series, places: this.places! };
    drawings.scene = scene;
    this.from = frame.from;
    const shown = drawings.shown();
    this.waiting = shown.flatMap(({ drawing, tool }) => (needsOlder(drawing, tool, scene) ? drawing.key : []));
    this.picture = shown.flatMap((each) => {
      const at = this.place(each.drawing, each.tool, scene);
      return at ? { ...each, at } : [];
    });
    this.painted = this.picture.map(({ drawing: { inputs }, tool, at, isSelected, prices }) => ({
      inputs,
      at,
      handles: isSelected ? at.handles : [],
      ends: isSelected && tool.freehand ? [at.points[0]!, at.points.at(-1)!] : [],
      old: prices === 'changed' ? besideIt(at.points, frame) : null,
    }));
    const { byHand } = drawings;
    if (!byHand) {
      return;
    }
    const { tool, draft } = byHand;
    const { inputs } = drawings.startOf(tool);
    const { points, handles } = pointsOf(draft, scene);
    const at = this.place({ points, inputs }, tool, scene);
    if (at) {
      this.painted = [...this.painted, { inputs, at, handles: at.points.slice(0, handles) }];
    }
  }

  private hitOf(
    { drawing: { key, locked, points }, tool, isSelected }: InPicture,
    { distance, handle }: NonNullable<ReturnType<typeof grabbed>>,
  ): Hit {
    const { drawings, chart } = this;
    const press = (at: PointerAt) => {
      drawings.finger = at.touch;
      drawings.select(key, true);
    };
    const canDrag = isSelected && drawings.canChange && !locked;
    return {
      distance,
      press,
      icon: tool.icon,
      selected: isSelected && drawings.isChosen,
      cursor: canDrag ? 'move' : 'pointer',
      // Read again while the list "Several things here" is open: it can have gone.
      get title() {
        const drawing = drawings.find(key);
        return drawing && titleOf(drawing, tool, chart);
      },
      items: () => chart.items(key),
      drag: canDrag
        ? (at) => holdDrawing(drawings, key, handle === null ? null : handlesOf(tool, points.length)[handle]!, at)
        : undefined,
    };
  }

  private place(drawing: Pick<StoredDrawing, 'points' | 'inputs'>, tool: AnyTool, scene: Scene): Placed | null {
    if (this.failed.has(tool)) {
      return null;
    }
    try {
      return placed(drawing, tool, scene, this.words);
    } catch (cause) {
      // It costs only its own drawings, and they stay stored.
      this.failed.add(tool);
      this.chart.reportError(new Error(`The tool "${tool.id}" failed: ${reasonOf(cause)}`, { cause }));
      return null;
    }
  }
}
