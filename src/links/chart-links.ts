import { element } from '../controls/element.ts';
import type { Crosshair, LinkOwner, Links, LinksChart } from '../link-rules.ts';
import type { ChartLink, CrosshairAt, Frame } from '../module-types.ts';
import { watchUse } from './in-use.ts';
import { LinkedCrosshair } from './linked-crosshair.ts';
import { RowPlace } from './row-place.ts';
import { wishes } from './wishes.ts';

const FRAME = {
  position: 'absolute',
  left: '0',
  top: '0',
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  border: '2px solid var(--candlespan-ring)',
  pointerEvents: 'none',
  forcedColorAdjust: 'none',
};

/** One for each chart. What a module has done with it is taken back when that leaves. */
export class ChartLinks implements Links {
  private readonly chart: LinksChart;
  private readonly crosshair: LinkedCrosshair;
  private readonly cross = wishes((at: CrosshairAt | null) => this.crosshair.show(at), null);
  private readonly marked = wishes((isOn: boolean) => this.mark(isOn), false);
  private readonly row = wishes(
    (page: HTMLElement | null, isShown: boolean) => this.rowPlace.put(page, isShown),
    null,
    true,
  );
  private readonly rowPlace: RowPlace;
  private frame: HTMLElement | undefined;

  constructor(chart: LinksChart) {
    this.chart = chart;
    this.crosshair = new LinkedCrosshair(chart);
    this.rowPlace = new RowPlace(chart.dom.around);
  }

  crossOn(frame: Frame): Crosshair | undefined {
    return this.crosshair.crossOn(frame);
  }

  drawn(at: CrosshairAt | null): void {
    this.crosshair.drawn(at);
  }

  of(module: LinkOwner): ChartLink {
    const { chart, crosshair, cross, marked, row } = this;
    const { root, around } = chart.dom;
    return {
      crosshair: {
        watch(listener) {
          if (!module.left) {
            module.unwatch.push(crosshair.watch((at) => void module.run(() => listener(at))));
          }
        },
        show: (at) => cross(module, at),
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
        if (!module.left) {
          module.unwatch.push(watchUse(parts, begin));
        }
      },
      mark: (isOn) => marked(module, isOn),
      placeRow(page, isShown = true) {
        if (page !== null && page?.nodeType !== 1) {
          throw new TypeError('placeRow needs an element, or null');
        }
        if (page) {
          chart.checkElement(page);
        }
        row(module, page, isShown);
      },
    };
  }

  private mark(isOn: boolean): void {
    this.frame ??= element(this.chart.dom.root, 'div', FRAME, { 'data-part': 'frame' });
    this.frame.style.display = isOn ? 'block' : 'none';
  }
}
