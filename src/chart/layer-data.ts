import type { Layer } from '../module-types.ts';
import { layersOf, type PaneSource } from './panes.ts';

type Data = Omit<Parameters<NonNullable<Layer['update']>>[0], 'waited'>;

/** Tells every layer the bars it is about to be drawn with, once for each change. */
export class LayerData {
  private data: Data | null = null;
  private batch = 0; // of `data`, and another one for none
  private readonly told = new WeakMap<Layer, number>(); // the last batch of each, unless its `update` has failed
  private shown: ReadonlySet<Layer> = new Set(); // in the last frame
  private readonly again = new Set<Layer>(); // that hear of the same data once more
  private readonly rejected = new Set<Layer>(); // async ones that failed: the frame went on without them
  private retries = 0;
  private readonly now: () => number;
  private since: number | null = null; // the first change that no layer has heard of

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  /** There is a change that no layer has heard of. */
  changed(): void {
    this.since ??= this.now();
  }

  /** What has changed is gone, and nobody will hear of it. The bars go too: there can be 100,000 of them. */
  cleared(): void {
    this.data = null;
    this.batch++;
    this.since = null;
  }

  /** These layers hear of the same data again with the next `update`. */
  tellAgain(layers: readonly Layer[]): void {
    for (const layer of layers) {
      this.again.add(layer);
    }
  }

  /** Null without a bar. */
  update(panes: readonly PaneSource[], data: Data | null): void {
    if (!data) {
      return this.cleared();
    }
    const { bars, symbol, complete, interval } = this.data ?? {};
    if (bars !== data.bars || symbol !== data.symbol || complete !== data.complete || interval !== data.interval) {
      this.data = data;
      this.batch++;
      this.forgetRejected();
    }
    const { told, again, batch } = this;
    const { since } = this;
    // Now, and not when it is asked for: a layer can ask in its own `update`.
    for (const layer of again) {
      told.delete(layer);
    }
    again.clear();
    const layers = new Set(panes.flatMap(layersOf));
    // Nobody has told one that was off the chart what came for its layers alone, such as a price of another symbol.
    for (const layer of this.shown) {
      if (!layers.has(layer)) {
        told.delete(layer);
      }
    }
    this.shown = layers;
    // Before the layers: one of them can bring another price, which waits for the next frame.
    this.since = null;
    try {
      for (const layer of layers) {
        const last = told.get(layer);
        if (last === batch) {
          continue;
        }
        const { retries } = this;
        // It is about the bars of the batch before. A layer that fails can stop halfway, and then nothing is certain.
        const changedFrom = last === batch - 1 ? data.changedFrom : 0;
        told.delete(layer);
        // An object for each, because a module can write into it.
        // The layers before it have taken their time too.
        const result: unknown = layer.update?.({
          ...data,
          changedFrom,
          waited: since === null ? 0 : this.now() - since,
        });
        // Only now: one that fails for the format of the page hears of these bars again. It still has the old values.
        told.set(layer, batch);
        // The page hears of the failure before this does, and may have set another format by now.
        Promise.resolve(result).catch(() => (retries === this.retries ? this.rejected.add(layer) : told.delete(layer)));
      }
    } catch (error) {
      // The frame ends early, and the layers behind this one have not heard of it.
      this.since = since ?? this.since;
      throw error;
    }
  }

  /** The format of the page may work again. Not for every frame: it can be a single price that it never writes. */
  retry(): void {
    this.retries++;
    this.forgetRejected();
  }

  private forgetRejected(): void {
    for (const layer of this.rejected) {
      this.told.delete(layer);
    }
    this.rejected.clear();
  }
}
