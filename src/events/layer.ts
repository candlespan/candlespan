import type { Frame, Hit, Layer, Painter, PointerAt } from '../module-types.ts';
import type { Theme } from '../types.ts';
import type { Feeds } from './feeds.ts';
import { signsOf, TARGET, TIGHT, type EventIndex } from './groups.ts';
import { hitOf, signAt, type HitActions } from './hits.ts';
import type { Looks } from './looks.ts';
import type { EventModel } from './model.ts';
import { paintSign, signColors, type Drawn, type SignColors } from './paint.ts';

export interface EventLayerParts {
  readonly model: EventModel;
  readonly feeds: Pick<Feeds, 'setChart' | 'now' | 'drawn'>;
  readonly looks: Looks;
  readonly actions: Omit<HitActions, 'revision'>;
  /** What is under a mouse. */
  hover(drawn: Drawn | null): void;
  /** Other events are at other bars now. Called while a frame is drawn. */
  moved(): void;
  /** Whether a finger can be used by now: a laptop can become a tablet. */
  hasFinger(): boolean;
  /** Of a color, for tests without a canvas. */
  readonly read?: ((css: string) => number) | undefined;
}

/** The signs of the events, above the candles. */
export class EventLayer implements Layer {
  /** Of the frame that was drawn last, as everything here. */
  drawn: readonly Drawn[] = [];
  bars: { readonly from: number; readonly to: number } = { from: 0, to: -1 };
  private index: EventIndex | undefined;
  private kept: { theme: Theme; of: SignColors } | undefined;
  private readonly actions: HitActions;

  constructor(private readonly parts: EventLayerParts) {
    this.actions = { ...parts.actions, revision: () => this.follow().revision };
  }

  get colors(): SignColors | undefined {
    return this.kept?.of;
  }

  /** With what is known by now, also before a frame has shown it. */
  follow(): EventModel {
    const { model, feeds } = this.parts;
    model.setEvents(feeds.now.events);
    return model;
  }

  update(data: Parameters<NonNullable<Layer['update']>>[0]): void {
    this.parts.model.setBars(data);
    this.parts.feeds.setChart(data);
  }

  draw(painter: Painter, frame: Frame): void {
    const { feeds, looks, read, moved, hasFinger } = this.parts;
    const { theme, from, to } = frame;
    if (this.kept?.theme !== theme) {
      this.kept = { theme, of: signColors(theme, read) };
    }
    const colors = this.kept.of;
    const { index } = this.follow();
    this.drawn = signsOf(index, frame, hasFinger() ? TARGET : TIGHT).map((sign) =>
      paintSign(painter, sign, looks, colors),
    );
    const isMoved = index !== this.index || from !== this.bars.from || to !== this.bars.to;
    this.index = index;
    this.bars = { from, to };
    feeds.drawn(frame);
    if (isMoved) {
      moved();
    }
  }

  hit(at: PointerAt): Hit | null {
    const found = signAt(this.drawn, at);
    if (!at.touch) {
      this.parts.hover(found?.drawn ?? null);
    }
    return found && hitOf(found.drawn, found.distance, this.actions);
  }
}
