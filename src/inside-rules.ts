import type { ChartController } from './chart/chart-controller.ts';
import type { ChartDom } from './chart/chart-dom.ts';
import type { ChartPicture } from './chart/chart-picture.ts';
import type { ViewState } from './chart/view-state.ts';
import type { BarLoader } from './data/loader.ts';
import type { ModuleChart } from './module-types.ts';
import { OURS } from './ours.ts';

/** What stands on a chart now, for what the page reads and changes by code. */
export interface InsideChart {
  readonly dom: Pick<ChartDom, 'root' | 'base' | 'overlay' | 'size'>;
  readonly viewState: Pick<ViewState, 'manualRange' | 'fitPrices'>;
  readonly loader: Pick<BarLoader, 'symbol' | 'complete'>;
  /** `watchers` hear of every frame, also of one that shows nothing. */
  readonly picture: Pick<ChartPicture, 'drawn' | 'watchers' | 'invalidate'>;
  /** `presses` hear of those that nobody else has taken. */
  readonly controls: Pick<ChartController, 'presses'>;
}

/** What the chart of a module has besides its published type. */
export interface WithInside {
  readonly [OURS]: (take: (chart: InsideChart) => void) => void;
}

/** Only for our own modules. `take` is called at once, and not by a chart that could not start. */
export const lookInside = (chart: ModuleChart, take: (chart: InsideChart) => void): void =>
  (chart as ModuleChart & WithInside)[OURS](take);
