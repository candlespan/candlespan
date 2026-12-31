import type { Crosshair, LinksChart } from '../link-rules.ts';
import type { CrosshairAt, Frame } from '../module-types.ts';

const isSame = (a: CrosshairAt | null, b: CrosshairAt | null) => a?.index === b?.index && a?.price === b?.price;

/** Tells modules where the crosshair of this chart stands, and keeps the one that a module shows here for another chart. */
export class LinkedCrosshair {
  private at: CrosshairAt | null = null;
  private told: CrosshairAt | null = null;
  private readonly listeners = new Set<(at: CrosshairAt | null) => void>();
  private readonly chart: Pick<LinksChart, 'own' | 'picture'>;

  constructor(chart: Pick<LinksChart, 'own' | 'picture'>) {
    this.chart = chart;
  }

  watch(listener: (at: CrosshairAt | null) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  show(at: CrosshairAt | null): void {
    if (isSame(at, this.at)) {
      return;
    }
    this.at = at && { index: at.index, price: at.price };
    if (at) {
      this.chart.own.crosshair = null;
    }
    this.chart.picture.repaint();
  }

  /** In the main pane. Undefined: that of the pointer counts, if there is one. */
  crossOn(frame: Frame): Crosshair | undefined {
    const { own } = this.chart;
    if (!this.at || own.crosshair || !own.showsCrosshair()) {
      return undefined;
    }
    const { index, price } = this.at;
    const y = price === null ? NaN : frame.y(price);
    // Without a height it is a line at the time alone.
    return { x: frame.x(index), y: y >= 0 && y < frame.height ? y : NaN, linked: true };
  }

  /** After a frame, with the own one in it. */
  drawn(at: CrosshairAt | null): void {
    if (isSame(at, this.told)) {
      return;
    }
    this.told = at;
    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) {
        listener(at);
      }
    }
  }
}
