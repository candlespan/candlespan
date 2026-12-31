import type { Frame, Painter } from '../module-types.ts';
import type { InputValues, Plot, Values } from './define.ts';
import { shiftOf } from './draw-plots.ts';

/** In CSS pixels, from the bar outwards. */
const [GAP, BETWEEN, ARROW, HALF, TO_TEXT, HALF_TEXT] = [6, 3, 7, 5, 9, 7];
/** Narrower bars have arrows only. */
const LEAST_BAR = 6;
/** shortcut: no text is measured, and this is a wide letter at 12 px. Too much room for some, until a frame can measure. */
const LETTER = 7;
/**
 * What an arrow and its text need, as a share of the bars in view. shortcut: a pane lower than 200 px, or one where another indicator
 * needs far more room than the bars, can still cover a text. Take the pixels once `range` knows them.
 */
const ROOM = 0.15;

export type MarkPlot = Extract<Plot, { type: 'mark' }>;

export interface Marks {
  readonly plot: MarkPlot;
  readonly values: Float64Array;
  readonly inputs: InputValues;
  /** The place of the first bar that can still change, -1 for none. */
  readonly unconfirmed: number;
  colorAt(bar: number): string | undefined;
  textAt(value: number): string | undefined;
}

export type Edges = (index: number) => { readonly high: number; readonly low: number } | null;

interface Mark {
  readonly index: number;
  readonly out: 1 | -1; // down, up
  readonly text: string;
  readonly color: string;
  readonly isHollow: boolean;
}

interface Taken {
  readonly ends: Map<number, number>; // what stands at a bar already, on each side of it
  readonly texts: { readonly x: number; readonly y: number; readonly width: number }[];
}

/** The layers of a pane get the same frame, so the marks of two indicators do not cover each other. */
const taken = /* @__PURE__ */ new WeakMap<Frame, Taken>();

/** The newest first: where there is no room for all texts, it has one. */
function marksOf(plots: readonly Marks[], { from, to }: Pick<Frame, 'from' | 'to'>): Mark[] {
  const marks = plots.flatMap(({ plot, values, inputs, colorAt, textAt, unconfirmed }) => {
    const shift = shiftOf(plot, inputs);
    const found: Mark[] = [];
    for (let index = from; index <= to; index++) {
      const bar = index - shift;
      const text = textAt(values[bar] ?? NaN);
      if (text) {
        found.push({
          index,
          out: plot.place === 'above' ? -1 : 1,
          text,
          color: colorAt(bar) ?? (inputs[plot.color] as string),
          isHollow: unconfirmed >= 0 && bar >= unconfirmed,
        });
      }
    }
    return found;
  });
  return marks.sort((one, other) => other.index - one.index);
}

/** The highest and the lowest number that these plots draw at a bar. */
export function edgesOf(plots: Readonly<Record<string, Plot>>, values: Values, inputs: InputValues): Edges {
  const lines = Object.entries(plots).flatMap(([name, plot]) =>
    plot.type === 'mark' ? [] : [{ values: values[name]!, shift: shiftOf(plot, inputs) }],
  );
  return (index) => {
    const all = lines.map(({ values, shift }) => values[index - shift] ?? NaN).filter((value) => !Number.isNaN(value));
    return all.length ? { high: Math.max(...all), low: Math.min(...all) } : null;
  };
}

/** The prices with the room for these marks, or the legend would lie on those of the highest bars. Null without a mark. */
export function rangeOfMarks(
  plots: readonly Marks[],
  from: number,
  to: number,
  edges: Edges,
): { min: number; max: number } | null {
  const marks = marksOf(plots, { from, to });
  if (!marks.length) {
    return null;
  }
  let [low, high] = [Infinity, -Infinity];
  for (let index = Math.max(0, from); index <= to; index++) {
    const at = edges(index);
    if (at) {
      [low, high] = [Math.min(low, at.low), Math.max(high, at.high)];
    }
  }
  const room = (high - low) * ROOM;
  let [min, max] = [low, high];
  for (const { index, out } of marks) {
    const at = edges(index);
    if (at && out > 0) {
      min = Math.min(min, at.low - room);
    }
    if (at && out < 0) {
      max = Math.max(max, at.high + room);
    }
  }
  return min <= max ? { min, max } : null;
}

/** Arrows that point at their bars, with their texts behind them. `edges`: what they stand at, null for the middle of the pane. */
export function drawMarks(painter: Painter, frame: Frame, plots: readonly Marks[], edges: Edges): void {
  const marks = marksOf(plots, frame);
  if (!marks.length) {
    return;
  }
  const { ends, texts } = taken.get(frame) ?? { ends: new Map<number, number>(), texts: [] };
  taken.set(frame, { ends, texts });
  const keyOf = (index: number, out: number) => out * (index + 1);
  /** Of the bar, or of what stands there already. */
  const endOf = (index: number, out: number) => {
    const at = edges(index);
    return ends.get(keyOf(index, out)) ?? (at ? frame.y(out < 0 ? at.high : at.low) : frame.height / 2);
  };
  for (const { index, out, color, isHollow } of marks) {
    const x = frame.x(index);
    const tip = endOf(index, out) + out * (ends.has(keyOf(index, out)) ? BETWEEN : GAP);
    const base = tip + out * ARROW;
    // It can go again, so it must not look like one that stays.
    if (!isHollow) {
      painter.fill([x - HALF, base, x, tip, x + HALF, base], [x - HALF, base, x, base, x + HALF, base], color);
    }
    // The edge of an area is not smooth.
    painter.line([x - HALF, base, x, tip, x + HALF, base, x - HALF, base], 1, color);
    ends.set(keyOf(index, out), base);
  }
  if (frame.barWidth < LEAST_BAR) {
    return;
  }
  for (const { index, out, text, color } of marks) {
    const width = text.length * LETTER;
    const x = Math.max(width / 2 + 2, Math.min(frame.width - width / 2 - 2, frame.x(index)));
    // Behind all bars and arrows that it would cover.
    const reach = Math.ceil((width / 2 + Math.abs(x - frame.x(index))) / frame.barWidth);
    let end = endOf(index, out);
    for (let other = Math.max(frame.from, index - reach); other <= Math.min(frame.to, index + reach); other++) {
      if (Math.abs(frame.x(other) - x) < (width + frame.barWidth) / 2) {
        end = out < 0 ? Math.min(end, endOf(other, out)) : Math.max(end, endOf(other, out));
      }
    }
    const y = end + out * TO_TEXT;
    if (
      texts.some((each) => Math.abs(each.x - x) < (each.width + width) / 2 + 4 && Math.abs(each.y - y) < 2 * HALF_TEXT)
    ) {
      continue;
    }
    painter.text(x, y, text, { color, align: 'center' });
    texts.push({ x, y, width });
    ends.set(keyOf(index, out), y + out * HALF_TEXT);
  }
}
