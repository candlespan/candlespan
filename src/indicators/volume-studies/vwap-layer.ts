import { legendRows } from '../../legend-rows.ts';
import type { Frame, Hit, LegendRow, Painter, PointerAt } from '../../module-types.ts';
import { nearLine } from '../../scale/near-line.ts';
import type { Bar } from '../../types.ts';
import type { ActiveItem } from '../active-list.ts';
import { paintHandle } from './handle.ts';
import { Picked, type Place } from './picked.ts';
import type { Data, Problem } from './ranges.ts';
import { plainRow, type Around } from './row.ts';
import type { StudyLayer } from './study-layer.ts';
import { vwapFrom, type Vwap } from './vwap.ts';

interface Counted extends Vwap {
  readonly bars: readonly Bar[];
  readonly from: number;
  readonly symbolId: string;
}

/** The average price of all that was traded since a bar that the trader has picked. */
export class VwapLayer implements StudyLayer {
  readonly legend = legendRows((index) => this.row(index));
  private item: ActiveItem;
  private readonly around: Around;
  private readonly ranges = new Picked();
  private data: Data | null = null;
  private frame: Frame | null = null;
  private problem: Problem | undefined;
  private counted: Counted | null = null;

  constructor(item: ActiveItem, around: Around) {
    this.item = item;
    this.around = around;
  }

  get history(): number {
    return this.item.entry.hidden ? 0 : this.ranges.history;
  }

  /** From a bar that a trader has picked. */
  needsBefore(time: number): boolean {
    return ((this.item.entry as Place).from ?? Infinity) < time;
  }

  follow(item: ActiveItem): void {
    this.item = item;
    if (item.entry.hidden) {
      this.forget();
    }
  }

  leave(): void {
    this.data = this.frame = null;
    this.forget();
  }

  update(data: Data): void {
    this.data = data;
  }

  draw(painter: Painter, frame: Frame): void {
    const { item, data, around } = this;
    this.frame = frame;
    around.drawn(frame);
    if (!data || item.entry.hidden) {
      return;
    }
    this.count(data, frame);
    const { counted } = this;
    if (!counted) {
      return;
    }
    const { color, lineWidth } = item.inputs as { color: string; lineWidth: number };
    const { values, from } = counted;
    const points: number[] = [];
    // One more on each side, so that the line goes to the edge.
    for (let i = Math.max(from, frame.from - 1); i <= Math.min(values.length - 1, frame.to + 1); i++) {
      points.push(frame.x(i), frame.y(values[i]!));
    }
    painter.line(points, lineWidth, color);
    if (from < frame.from || from > frame.to || Number.isNaN(values[from]!)) {
      return;
    }
    const [x, y] = [frame.x(from), frame.y(values[from]!)];
    if (around.isSelected(item.key)) {
      paintHandle(painter, x, y, color, frame.theme.background);
    } else {
      painter.line([x, y, x, y], lineWidth + 5, color);
    }
  }

  hit(at: PointerAt): readonly Hit[] {
    const { counted, frame, item, around } = this;
    const grip = around.gripOf(item);
    if (!counted || !frame || !grip) {
      return [];
    }
    const { values, from } = counted;
    const isSelected = around.isSelected(item.key);
    const start = Math.hypot(at.x - frame.x(from), at.y - frame.y(values[from]!));
    // Of a line that has just begun the first point is all that there is.
    if (start <= at.reach) {
      return [
        {
          ...grip,
          distance: start,
          ...(isSelected && {
            cursor: 'ew-resize',
            drag: (at: PointerAt) => around.hold(item, { from, to: from }, 'from', at),
          }),
        },
      ];
    }
    const distance = nearLine(frame, at, (i) => (i >= from && i < values.length ? frame.y(values[i]!) : NaN));
    return distance <= at.reach ? [{ ...grip, distance }] : [];
  }

  private count(data: Data, frame: Frame): void {
    const { item, counted, around } = this;
    const { bars, symbol, interval } = data;
    const { ranges, problem } = this.ranges.find(data, frame, item.entry as Place);
    this.problem = problem;
    const [range] = ranges;
    if (range && counted?.bars === bars && counted.from === range.from && counted.symbolId === symbol.id) {
      return;
    }
    this.counted = range ? { ...vwapFrom(bars, range.from), bars, from: range.from, symbolId: symbol.id } : null;
    if (!this.counted && !counted) {
      return;
    }
    const last = bars.at(-1)!;
    const value = this.counted?.values.at(-1) ?? NaN;
    around.shown(
      item.key,
      range
        ? {
            id: 'anchoredVwap',
            symbolId: symbol.id,
            interval,
            time: last.time,
            value: Number.isNaN(value) ? null : value,
            open: last.closed !== true,
          }
        : null,
    );
  }

  private forget(): void {
    this.counted = null;
    this.problem = undefined;
    this.around.shown(this.item.key, null);
  }

  private row(index: number): LegendRow {
    const { item, around, counted, data } = this;
    const { row, isDone } = plainRow(item, around, this.problem);
    if (isDone || !counted || !data) {
      return row;
    }
    const { text, format, dateOf } = around;
    const { values, brokenAt, from, bars } = counted;
    const since = text('since {date}', { date: dateOf(bars[from]!.time, data.interval) });
    const value = values[Math.min(index, values.length - 1)]!;
    const { color } = item.inputs as { color: string };
    const shown = [
      ...(Number.isNaN(value) ? [] : [{ text: format(value), color }]),
      { text: since, color: around.state().theme.text, extra: true },
    ];
    if (brokenAt === null) {
      return { ...row, values: shown };
    }
    return {
      ...row,
      always: true,
      values: shown,
      note: { text: text('no volume at {date}', { date: dateOf(bars[brokenAt]!.time, data.interval) }), kind: 'quiet' },
    };
  }
}
