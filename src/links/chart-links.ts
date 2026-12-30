import { element } from '../controls/element.ts';
import type { Crosshair, LinkOwner, Links, LinksChart } from '../link-rules.ts';
import type { ChartLink, CrosshairAt, Frame } from '../module-types.ts';
import { watchUse } from './in-use.ts';
import { LinkedCrosshair } from './linked-crosshair.ts';
import { RowPlace } from './row-place.ts';

const FRAME = {
  ...{ position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', boxSizing: 'border-box' },
  ...{ border: '2px solid var(--candlespan-ring)', pointerEvents: 'none', forcedColorAdjust: 'none' },
};

/** One for each chart. What a module has done with it is taken back when that leaves. */
export class ChartLinks implements Links {
  private readonly chart: LinksChart;
  private readonly crosshair: LinkedCrosshair;
  private readonly row: RowPlace;
  private frame: HTMLElement | undefined;

  constructor(chart: LinksChart) {
    this.chart = chart;
    this.crosshair = new LinkedCrosshair(chart);
    this.row = new RowPlace(chart.dom.around);
  }

  crossOn(frame: Frame): Crosshair | undefined {
    return this.crosshair.crossOn(frame);
  }

  drawn(at: CrosshairAt | null): void {
    this.crosshair.drawn(at);
  }

  of(module: LinkOwner): ChartLink {
    const { chart, crosshair, row } = this;
    const { root, around } = chart.dom;
    const undone = new Set<() => void>();
    /** From the first call on `undo` runs when the module leaves. */
    const change = (undo: () => void, run: () => void) => {
      if (module.left) return;
      if (!undone.has(undo)) module.unwatch.push(undo);
      undone.add(undo);
      run();
    };
    const hide = () => crosshair.show(null);
    const unmark = () => this.mark(false);
    const putBack = () => row.put(null, true);
    return {
      crosshair: {
        watch(listener) {
          if (!module.left) module.unwatch.push(crosshair.watch((at) => void module.run(() => listener(at))));
        },
        show: (at) => change(hide, () => crosshair.show(at)),
      },
      watchUse(listener) {
        // shortcut: not in `inPage`, whose elements come and go. Listen there too once somebody puts a search of one of several charts there.
        const parts = [root, around.row, around.side, around.dock, around.over];
        const safely = (run: () => void) => () => void (module.left || module.run(run));
        const begin = () => {
          let use = () => {};
          safely(() => (use = listener()))();
          return safely(use);
        };
        if (!module.left) module.unwatch.push(watchUse(parts, begin));
      },
      mark: (isOn) => change(unmark, () => this.mark(isOn)),
      placeRow(page, isShown = true) {
        if (page !== null && page?.nodeType !== 1) throw new TypeError('placeRow needs an element, or null');
        if (page) chart.checkElement(page);
        change(putBack, () => row.put(page, isShown));
      },
    };
  }

  private mark(isOn: boolean): void {
    this.frame ??= element(this.chart.dom.root, 'div', FRAME, { 'data-part': 'frame' });
    this.frame.style.display = isOn ? 'block' : 'none';
  }
}
