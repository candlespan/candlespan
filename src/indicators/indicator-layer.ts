import { sameJson } from '../json.ts';
import { legendRows } from '../legend-rows.ts';
import type { Frame, Hit, Layer, LegendRow, ModuleChart, Painter, PointerAt } from '../module-types.ts';
import type { Bar, ChartState, Language } from '../types.ts';
import type { ActiveItem } from './active-list.ts';
import { colorReader } from './colors.ts';
import type { InputValues, Plot, Values } from './define.ts';
import { drawFill } from './draw-fill.ts';
import { drawMarks, edgesOf, rangeOfMarks, type Edges, type Marks } from './draw-marks.ts';
import { distanceToPlot, drawPlot, shiftOf } from './draw-plots.ts';
import { shownText, type RowSays } from './later-row.ts';
import type { Data } from './values-now.ts';
import type { IndicatorValues } from './watch-values.ts';
import { writeNumber } from '../controls/write-number.ts';

const DASH = 4;

/** Where a layer has its values from: calculated in the frame, or later. The optional ones are of the latter. */
export interface ValueSource {
  readonly history: number;
  /** The same with the first visible bar at `from`, where that makes a difference. */
  historyAt?(from: number): number;
  /** Whether all bars have to stay. */
  needsAll(): boolean;
  /** Its row has no title and no values then. */
  readonly failed: boolean;
  /** The place of the last bar that it has values for, also none. -1 without any. */
  readonly newest: number;
  /** The place of the first bar whose values can still change, because a bar has not closed. -1 for none. */
  readonly unconfirmed: number;
  /** Whether another symbol or an answer can still change the values of this bar, although it has closed. */
  isOpen?(at: number): boolean;
  update(data: Data): void;
  setInputs(inputs: InputValues): void;
  read(): Values | null;
  /** What the number of a mark in these values stands for. */
  textAt(value: number): string | undefined;
  /** Undefined: only its title and its values. */
  row?(index: number, words: { readonly text: ModuleChart['text']; readonly language: Language }): RowSays | undefined;
  /** What other symbols are called that it is calculated with. They stand behind its title. */
  readonly symbols?: readonly string[];
  /** The chart goes to another symbol or interval. */
  leave?(): void;
  press?(): void;
  destroy?(): void;
}

interface Surroundings {
  /** Of the pane that it is in. */
  format(value: number): string;
  readonly text: ModuleChart['text'];
  isShown(): boolean; // in the legend
  actions(title: string): LegendRow['actions'];
  state(): ChartState;
  /** It may have other values from now on. */
  changed(): void;
}

/** The name and the numbers among the inputs, except those that only change the look: "SMA 50". */
export function titleOf(
  { indicator, inputs }: Pick<ActiveItem, 'indicator' | 'inputs'>,
  text: ModuleChart['text'],
  locale?: string,
): string {
  // One of another module, which draws it. None of its numbers tells it from another one.
  if (!Object.keys(indicator.plots).length) {
    return text(indicator.name);
  }
  const look = [
    ...Object.values(indicator.plots).map((plot) => 'width' in plot && plot.width),
    ...(indicator.fills ?? []).map(({ opacity }) => opacity),
  ];
  const numbers = Object.entries(indicator.inputs)
    .filter(([input, { type }]) => (type === 'integer' || type === 'number') && !look.includes(input))
    .map(([input]) => writeNumber(inputs[input] as number, locale));
  return [text(indicator.name), ...numbers].join(' ');
}

/** One indicator of the list. If its code throws, it shows that in its row, and everything else goes on. */
export class IndicatorLayer implements Layer {
  readonly indicator: ActiveItem['indicator'];
  private readonly around: Surroundings;
  private readonly plots: readonly (readonly [string, Plot])[];
  inputs: InputValues;
  private isHidden: boolean;
  private bars: readonly Bar[] = [];
  private from = 0; // the first visible bar
  private hasLeft = false; // `bars` are of another symbol or interval than the chart
  readonly legend = legendRows((index) => this.row(index));
  /** Its fills, if it has any. Under the candles, or they would wash out their colors. */
  readonly below: Layer | undefined;

  constructor(
    { indicator, inputs, entry }: ActiveItem,
    private readonly values: ValueSource,
    around: Surroundings,
  ) {
    this.indicator = indicator;
    this.around = around;
    this.plots = Object.entries(indicator.plots);
    this.inputs = inputs;
    this.isHidden = Boolean(entry.hidden);
    if (indicator.fills?.length) {
      this.below = { order: 'below', draw: (painter, frame) => this.drawFills(painter, frame) };
    }
  }

  get history(): number {
    // What is drawn at the first visible bar can belong to one so many bars before it.
    return (
      (this.values.historyAt?.(this.from) ?? this.values.history) +
      Math.max(0, ...this.plots.map(([, plot]) => shiftOf(plot, this.inputs)))
    );
  }

  /** Without a warmup it can be a sum from the first bar on, as OBV: another first bar would change all of its values. */
  needsBefore(): boolean {
    return this.values.needsAll();
  }

  /** The same item with other inputs, or hidden. */
  follow({ inputs, entry }: ActiveItem): void {
    this.isHidden = Boolean(entry.hidden);
    if (!sameJson(inputs, this.inputs)) {
      this.inputs = inputs;
      this.values.setInputs(inputs);
      this.around.changed();
    }
    this.readHidden();
  }

  /** Nobody draws it, and the symbols of before would stay loaded and in its title. */
  private readHidden(): void {
    if (this.isHidden && !this.hasLeft && this.values.symbols?.length) {
      this.values.read();
    }
  }

  /** The chart goes to another symbol or interval. */
  leave(): void {
    this.hasLeft = true;
    this.values.leave?.();
  }

  /** What it says about the bar that is `back` bars before the newest one with values, for the page. */
  reading(back: number): IndicatorValues | null {
    const values = this.hasLeft ? null : this.values.read();
    const at = this.values.newest - back;
    const bar = this.bars[at];
    if (!values || !bar) {
      return null;
    }
    const of = ([plot, { type }]: (typeof this.plots)[number]) => {
      const value = values[plot]![at]!;
      return [plot, type === 'mark' ? (this.values.textAt(value) ?? null) : Number.isNaN(value) ? null : value];
    };
    const isOver = bar.closed === true || at < this.bars.length - 1;
    return {
      time: bar.time,
      closed: isOver && !this.values.isOpen?.(at),
      values: Object.fromEntries(this.plots.map(of)),
    };
  }

  update(data: Data): void {
    const { hasLeft } = this;
    this.hasLeft = false;
    this.bars = data.bars;
    this.values.update(data);
    if (hasLeft) {
      this.readHidden();
    }
    this.around.changed();
  }

  range(from: number, to: number): { min: number; max: number } | null {
    if (this.isHidden) {
      return null;
    }
    const values = this.values.read();
    let [min, max] = [Infinity, -Infinity];
    for (const [name, plot] of this.plots) {
      const { type } = plot;
      if (type === 'mark' || ('scales' in plot && plot.scales === false)) {
        continue;
      }
      const shift = shiftOf(plot, this.inputs);
      const all = values?.[name] ?? new Float64Array();
      // Once the last bar can be seen, so can what lies right of it.
      const end = to >= all.length - 1 ? to : to - shift;
      for (const value of all.subarray(Math.max(0, from - shift), Math.max(0, end + 1))) {
        if (Number.isNaN(value)) {
          continue;
        }
        // Columns begin at the zero line.
        min = Math.min(min, value, type === 'columns' ? 0 : value);
        max = Math.max(max, value, type === 'columns' ? 0 : value);
      }
    }
    const { marks, edges } = this.marksIn(values);
    const room = rangeOfMarks(marks, from, to, edges);
    if (room) {
      [min, max] = [Math.min(min, room.min), Math.max(max, room.max)];
    }
    return min <= max ? { min, max } : null;
  }

  draw(painter: Painter, frame: Frame): void {
    if (this.isHidden) {
      return;
    }
    this.from = frame.from;
    const values = this.values.read();
    if (!values) {
      return;
    }
    for (const level of this.indicator.levels ?? []) {
      const y = frame.y(level);
      for (let x = 0; x < frame.width; x += 2 * DASH) {
        painter.rect(x, y, DASH, 1, frame.theme.crosshair);
      }
    }
    const { indicator, inputs } = this;
    for (const [name, plot] of this.plots) {
      if (plot.type !== 'mark') {
        drawPlot(painter, frame, {
          plot,
          values: values[name]!,
          inputs,
          colorAt: colorReader(indicator, name, values, inputs),
        });
      }
    }
    const { marks, edges } = this.marksIn(values);
    drawMarks(painter, frame, marks, edges);
  }

  /** Its lines, points and columns. Only for a menu, so the chart is pressed and dragged through them. */
  hit(at: PointerAt, frame: Frame): Hit | null {
    const values = this.isHidden ? null : this.values.read();
    if (!values) {
      return null;
    }
    const distances = this.plots.map(([name, plot]) =>
      plot.type === 'mark' ? Infinity : distanceToPlot(frame, at, plot, values[name]!, shiftOf(plot, this.inputs)),
    );
    const distance = Math.min(...distances);
    return distance <= at.reach ? { distance, items: 'row' } : null;
  }

  /** `edges`: what they stand at. */
  private marksIn(values: Values | null): { readonly marks: readonly Marks[]; readonly edges: Edges } {
    const { indicator, inputs } = this;
    if (!values) {
      return { marks: [], edges: () => null };
    }
    const { unconfirmed } = this.values;
    return {
      marks: this.plots.flatMap(([name, plot]) =>
        plot.type === 'mark'
          ? {
              plot,
              values: values[name]!,
              inputs,
              unconfirmed,
              textAt: (value) => this.values.textAt(value),
              colorAt: colorReader(indicator, name, values, inputs),
            }
          : [],
      ),
      edges: indicator.pane === 'main' ? (index) => this.bars[index] ?? null : edgesOf(indicator.plots, values, inputs),
    };
  }

  private drawFills(painter: Painter, frame: Frame): void {
    if (this.isHidden) {
      return;
    }
    const values = this.values.read();
    if (!values) {
      return;
    }
    for (const fill of this.indicator.fills ?? []) {
      drawFill(painter, frame, this.indicator.plots, values, fill, this.inputs);
    }
  }

  private row(index: number): LegendRow | null {
    if (this.isHidden) {
      return this.hiddenRow();
    }
    // Read once: a moment later the value can be too old.
    const { format, text, state, isShown } = this.around;
    const { theme, language } = state();
    const says = this.values.row?.(index, { text, language });
    const values = says ? says.values : this.values.read();
    const { indicator, inputs, plots } = this; // after `read`, which may change the inputs
    const title = this.title();
    const row = { key: indicator.id, actions: this.actions(title, says?.press) };
    // Always said, or a trader would miss a line and not know why.
    if (this.values.failed) {
      return { ...row, always: true, label: text('{module}: error', { module: text(indicator.name) }), values: [] };
    }
    const note = this.noteOf(says, values);
    if (!isShown() && !note.always) {
      return null;
    }
    const at = says ? says.at : index;
    const credit = 'credit' in indicator && indicator.credit;
    return {
      ...row,
      ...note,
      label: credit ? `${title} · ${shownText(text, credit)}` : title,
      values: plots.flatMap(([plot, definition]) => {
        const place = at - shiftOf(definition, inputs);
        const value = values?.[plot]![place] ?? NaN;
        const mark = definition.type === 'mark' ? (this.values.textAt(value) ?? '') : undefined;
        // A dash would say that one is missing.
        if (mark === '') {
          return [];
        }
        const own = values && colorReader(indicator, plot, values, inputs)(place);
        const color =
          own ?? (definition.color === undefined ? (value < 0 ? theme.down : theme.up) : inputs[definition.color]);
        return {
          text: mark ?? (Number.isNaN(value) ? '–' : format(value)),
          color: color as string,
          ...(says?.late && { late: true }),
        };
      }),
    };
  }

  private title(): string {
    const { text, state } = this.around;
    return [titleOf(this, text, state().language.locale), ...(this.values.symbols ?? [])].join(' · ');
  }

  /** Without values: they belong to lines that nobody sees. */
  private hiddenRow(): LegendRow | null {
    const { indicator } = this;
    const { text, isShown } = this.around;
    const title = this.title();
    return isShown()
      ? {
          key: indicator.id,
          label: title,
          values: [],
          note: { text: text('hidden'), kind: 'quiet' },
          actions: this.actions(title, undefined),
        }
      : null;
  }

  /** A mark that is known only later looks as if somebody had known it at its bar. */
  private noteOf(says: RowSays | undefined, values: Values | null): Pick<LegendRow, 'always' | 'note'> {
    const { text } = this.around;
    const { unconfirmed } = this.values;
    const canGo =
      unconfirmed >= 0 &&
      this.plots.some(
        ([name, plot]) =>
          plot.type === 'mark' && values?.[name]?.subarray(unconfirmed).some((value) => this.values.textAt(value)),
      );
    const shifts = this.plots
      .map(([, plot]) => (plot.type === 'mark' ? -shiftOf(plot, this.inputs) : 0))
      .filter(Boolean);
    if ((!shifts.length && !canGo) || says?.note?.kind === 'error') {
      return { always: says?.always, note: says?.note };
    }
    const notes = [...new Set(shifts)]
      .sort((one, other) => one - other)
      .map((count) => (count === 1 ? text('drawn 1 bar later') : text('drawn {count} bars later', { count })));
    return {
      always: true,
      note: {
        text: [says?.note?.text, ...notes, canGo && text('not confirmed yet')].filter(Boolean).join(', '),
        kind: 'quiet',
      },
    };
  }

  private actions(indicator: string, press: RowSays['press'] | undefined): LegendRow['actions'] {
    const { text, actions } = this.around;
    const own = actions(indicator);
    if (!press) {
      return own;
    }
    const label =
      press === 'try' ? text('Try again: {indicator}', { indicator }) : text('Start again: {indicator}', { indicator });
    return [{ icon: 'again', label, run: () => this.values.press?.() }, ...(own ?? [])];
  }
}
