import type { Pane } from '../../module-types.ts';
import type { ActiveItem } from '../active-list.ts';
import { Picked } from './picked.ts';
import { Days, inView } from './ranges.ts';
import { ProfileLayer } from './profile-layer.ts';
import type { Around } from './row.ts';
import type { StudyLayer } from './study-layer.ts';
import type { Study } from './types.ts';
import { VwapLayer } from './vwap-layer.ts';

/** Another layout can have another kind of study under the same key. */
const isOf = ({ key, id }: Shown, item: ActiveItem) => key === item.key && id === item.entry.id;

const layerOf = (item: ActiveItem, around: Around): StudyLayer => {
  const make: Record<Study['id'], () => StudyLayer> = {
    visible: () => new ProfileLayer(item, inView(), around),
    sessions: () => new ProfileLayer(item, new Days(), around),
    fixed: () => new ProfileLayer(item, new Picked(), around),
    anchoredVwap: () => new VwapLayer(item, around),
  };
  return make[item.entry.id as Study['id']]();
};

interface Shown {
  readonly key: string;
  readonly id: string;
  readonly layer: StudyLayer;
  end(): void;
}

/** The studies in the main pane, in the order of the list. */
export class ShownStudies {
  private shown: readonly Shown[] = [];
  private readonly pane: Pick<Pane, 'addLayer'>;
  private readonly around: Around;

  constructor(pane: Pick<Pane, 'addLayer'>, around: Around) {
    this.pane = pane;
    this.around = around;
  }

  /** From the first one on that is new or has moved they are put on again. */
  show(items: readonly ActiveItem[]): void {
    const { shown } = this;
    const at = items.findIndex((item, i) => !shown[i] || !isOf(shown[i], item));
    const same = at < 0 ? items.length : at;
    const others = shown.slice(same);
    for (const { end } of others) {
      end();
    }
    this.shown = items.map((item, i) =>
      i < same ? shown[i]! : this.put(item, others.find((each) => isOf(each, item))?.layer),
    );
    // First: with the key goes what the page reads of it.
    for (const each of others) {
      if (!items.some((item) => isOf(each, item))) {
        each.layer.leave();
      }
    }
    items.forEach((item, i) => this.shown[i]!.layer.follow(item));
  }

  /** The chart goes to another symbol or interval. */
  leave(): void {
    for (const { layer } of this.shown) {
      layer.leave();
    }
  }

  /** The one whose row says for all that numbers are estimates: the first that shows some at this bar. */
  estimateAt(index: number): string | undefined {
    return this.shown.find(({ layer }) => layer.isEstimateAt?.(index))?.key;
  }

  private put(item: ActiveItem, layer = layerOf(item, this.around)): Shown {
    const ends = [layer, ...(layer.above ? [layer.above] : [])].map((each) => this.pane.addLayer(each));
    return { key: item.key, id: item.entry.id, layer, end: () => ends.forEach((end) => end()) };
  }
}
