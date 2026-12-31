import type { ChosenScale, Picked, PickInput } from '../scale/scale-in-use.ts';
import { indexAtX } from '../scale/view.ts';
import type { Bar } from '../types.ts';
import type { FrameLayout } from './frame-layout.ts';
import { layersOf, type PaneSource } from './panes.ts';

/** How many bars the layers need. One by one: what is no number in one must not hide what another one needs. */
const historyOf = (panes: readonly PaneSource[]) =>
  panes.flatMap(layersOf).reduce((most, { history = 0 }) => (history > most ? history : most), 0);

/** How far back the bars of a symbol have to reach: for the view, for the layers and for a picked day. */
export class OlderBars {
  history = 0; // that the layers of the last frame need before the first visible one
  private picked: Picked | null = null;

  /** Time of the bar that the picked day begins with, Infinity without one. */
  get base(): number {
    return this.picked?.time ?? Infinity;
  }

  /** Once in every frame: the bar that the picked day begins with, or why there is none. It costs nothing while nobody wants a percentage. */
  pick({ labels, since }: ChosenScale, input: PickInput): Picked['at'] | null {
    this.picked = labels && since !== undefined ? labels.pick(since, input, this.picked) : null;
    return this.picked && this.picked.at;
  }

  /** Half a screen of spare bars on the left, too. The loader ignores it at the end of history. */
  needed({ view, width, visible }: FrameLayout, length: number, panes: readonly PaneSource[]): boolean {
    this.history = visible ? historyOf(panes) : 0;
    if (!width) {
      return false;
    }
    if (this.picked?.at === 'loading' || indexAtX(view, width, length, 0) < width / view.barWidth / 2) {
      return true;
    }
    return visible !== null && visible.from < this.history;
  }

  /** How many of the oldest bars can go: 0 up to a tenth above `most`, so that it is rare, and while one of them is still needed. After `needed`. */
  spare(
    { view, width, visible }: FrameLayout,
    bars: readonly Bar[],
    panes: readonly PaneSource[],
    most: number | false,
  ): number {
    const { length } = bars;
    if (!most || length <= 1.1 * most || visible?.to !== length - 1) {
      return 0;
    }
    const count = Math.floor(Math.min(length - most, visible.from - Math.max(this.history, width / view.barWidth)));
    if (count < most / 10) {
      return 0;
    }
    const first = bars[count]!.time;
    return this.base < first || panes.flatMap(layersOf).some((layer) => layer.needsBefore?.(first)) ? 0 : count;
  }
}
