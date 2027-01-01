import type { Frame, Hit, Layer, Painter, PointerAt } from '../module-types.ts';
import type { Theme } from '../types.ts';
import type { HeldAlert } from './hold.ts';
import { labelsOf, placedIn, TARGET, TIGHT } from './labels.ts';
import { alertColors, paintLabel, paintLine, SIZE, type AlertColors, type Painted } from './paint.ts';
import type { ChartData, Seat } from './seat.ts';
import type { Alert } from './types.ts';

export interface AlertLayerParts {
  readonly seat: Pick<Seat, 'setData' | 'drawn'>;
  /** Of the chart that watches the alerts itself. */
  needsBefore(time: number): boolean;
  /** Those that stand on this chart now. */
  active(): readonly Alert[];
  /** Prices that are being written: nothing watches them yet. */
  saving(): readonly number[];
  /** The one that a trader moves now. */
  held(): HeldAlert | null;
  hits(painted: readonly Painted[], at: PointerAt): Hit[];
  /** "Alert 103.00", or a count. */
  words(alerts: readonly Alert[], price: number): string;
  savingWords(price: number): string;
  color(): string | undefined;
  /** In CSS pixels. */
  measure(text: string, font: string): number;
  /** Whether a finger can be used by now: a laptop can become a tablet. */
  hasFinger(): boolean;
  /** Of a color, for tests without a canvas. */
  readonly read?: ((css: string) => number) | undefined;
}

/** The lines of the alerts, above the candles. */
export class AlertLayer implements Layer {
  /** Of the frame that was drawn last. */
  painted: readonly Painted[] = [];
  frame: Frame | null = null;
  private readonly parts: AlertLayerParts;
  private kept: { theme: Theme; color: string | undefined; of: AlertColors } | undefined;

  constructor(parts: AlertLayerParts) {
    this.parts = parts;
  }

  update(data: ChartData): void {
    this.parts.seat.setData(data);
  }

  needsBefore(time: number): boolean {
    return this.parts.needsBefore(time);
  }

  draw(painter: Painter, frame: Frame): void {
    const { seat, active, saving, words, savingWords, color, measure, hasFinger, read } = this.parts;
    const { theme, width, height } = frame;
    if (this.kept?.theme !== theme || this.kept.color !== color()) {
      this.kept = { theme, color: color(), of: alertColors(theme, color(), read) };
    }
    const colors = this.kept.of;
    const held = this.parts.held();
    const placed = placedIn(
      active().filter(({ id }) => id !== held?.alert.id),
      ({ rule }) => rule.price,
      frame,
    );
    const inPlot = (price: number, words: string) => ({ words, y: frame.y(price) });
    // Each with a label of its own above the others, and nobody can press them.
    const own = [
      ...saving().map((price) => inPlot(price, savingWords(price))),
      ...(held ? [inPlot(held.price, words([held.alert], held.price))] : []),
    ].filter(({ y }) => y >= 0 && y <= height);
    for (const each of [...placed, ...own]) {
      paintLine(painter, each, width, colors);
    }
    const font = `${SIZE}px ${theme.fontFamily}`;
    this.painted = labelsOf(placed, frame, hasFinger() ? TARGET : TIGHT).map((label) => {
      const text = words(
        label.placed.map(({ alert }) => alert),
        label.placed[0]!.price,
      );
      return paintLabel(painter, label, { text, width: measure(text, font) }, colors, false);
    });
    for (const { words: text, y } of own) {
      paintLabel(painter, { placed: [], x: width / 2, y }, { text, width: measure(text, font) }, colors, held !== null);
    }
    this.frame = frame;
    if (held) {
      held.drawn = held.price;
    }
    seat.drawn();
  }

  hit(at: PointerAt): Hit[] {
    return this.parts.hits(this.painted, at);
  }
}
