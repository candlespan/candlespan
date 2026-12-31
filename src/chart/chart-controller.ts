import type { BarLoader } from '../data/loader.ts';
import { barAt, visibleRange, xOfIndex } from '../scale/view.ts';
import type { ChartArea, ChartControls } from './chart-controls.ts';
import type { FrameLayout } from './frame-layout.ts';
import type { Crosshair } from './legend-fade.ts';
import type { Selection } from './selection.ts';
import type { ViewState } from './view-state.ts';

export interface ControllerDependencies {
  viewState: ViewState;
  selection: Pick<Selection, 'lose'>;
  data: Pick<BarLoader, 'bars' | 'symbol'>;
  layout(): FrameLayout | null; // of the last drawn frame
  invalidate(): void; // the view changed
  repaint(): void; // only the crosshair changed
  showsCrosshair(): boolean;
  hasPriceAxis(): boolean;
  hasOwnFormat(): boolean; // the page writes the prices
}

/** Turns input into changes of the view and keeps the crosshair. Nothing moves under what a module lets a pointer hold. */
export class ChartController implements ChartControls {
  crosshair: Crosshair | null = null;
  readonly presses = new Set<ChartControls['pressed']>();
  readonly chart: ControllerDependencies;

  constructor(chart: ControllerDependencies) {
    this.chart = chart;
  }

  panBy(dx: number, dy: number): number {
    const { viewState, data } = this.chart;
    if (!data.bars.length || viewState.held) {
      return dx;
    }
    const applied = viewState.pan(
      dx,
      this.chart.hasPriceAxis() ? dy : 0,
      this.chart.layout(),
      data.bars.length,
      data.symbol!.tickSize,
    );
    this.chart.invalidate();
    return applied;
  }

  zoomBy(x: number, factor: number): void {
    const { viewState, data } = this.chart;
    const width = this.plotWidth();
    if (!width || !data.bars.length || viewState.held) {
      return;
    }
    viewState.zoom(x, factor, width, data.bars.length);
    this.chart.invalidate();
  }

  keepPrices(): () => void {
    const { viewState } = this.chart;
    const { manualRange } = viewState;
    return () => {
      // Not if they fit again by now.
      if (!viewState.manualRange || viewState.held) {
        return;
      }
      viewState.manualRange = manualRange;
      this.chart.invalidate();
    };
  }

  scalePrice(factor: number): void {
    const { viewState, data } = this.chart;
    const tickSize = data.symbol?.tickSize;
    // The page can turn the axis off while it is dragged, and then nobody could reset it.
    if (!tickSize || !this.chart.hasPriceAxis() || viewState.held) {
      return;
    }
    viewState.scalePrice(factor, this.chart.layout(), data.bars, tickSize);
    this.chart.invalidate();
  }

  resetPrice(): void {
    const { viewState } = this.chart;
    if (viewState.held) {
      return;
    }
    viewState.manualRange = null;
    this.chart.invalidate();
  }

  /** Follows the pointer also while nobody sees it, so that it is in the right place once it is on again. */
  setCrosshair(point: Crosshair | null): void {
    this.crosshair = point;
    if (this.showsCrosshair()) {
      this.chart.repaint();
    }
  }

  moveCrosshair(bars: number): void {
    const { viewState, data } = this.chart;
    const layout = this.chart.layout();
    const { length } = data.bars;
    if (!layout?.visible || !length || viewState.held || !this.showsCrosshair()) {
      return;
    }
    const { width, panes } = layout;
    const from = this.crosshair && barAt(viewState.shown, layout, length, this.crosshair);
    // Not that of the last frame: older bars that have come since then have moved every index.
    const index = Math.min(
      length - 1,
      Math.max(0, from === null ? (visibleRange(viewState.shown, width, length)?.to ?? 0) : from + bars),
    );
    // The whole bar comes into the plot.
    const half = viewState.shown.barWidth / 2;
    const x = xOfIndex(viewState.shown, width, length, index);
    const inside = Math.max(half, Math.min(width - half, x));
    if (inside !== x) {
      this.panBy(inside - x, 0);
    }
    const { height, axis } = panes[0]!;
    const y = from === null ? Math.min(height - 1, Math.max(0, axis!.y(data.bars[index]!.close))) : this.crosshair!.y;
    this.setCrosshair({ x: inside, y, byKey: true });
  }

  showsCrosshair(): boolean {
    return this.chart.showsCrosshair();
  }

  hasCrosshair(): boolean {
    const { crosshair } = this;
    if (!crosshair || crosshair.x < 0 || crosshair.y < 0) {
      return false;
    }
    return ['plot', 'pane'].includes(this.areaAt(crosshair.x, crosshair.y));
  }

  plotWidth(): number {
    return this.chart.layout()?.width ?? 0;
  }

  lastBarX(): number | null {
    const width = this.plotWidth();
    const { length } = this.chart.data.bars;
    if (!width || !length) {
      return null;
    }
    const x = xOfIndex(this.chart.viewState.shown, width, length, length - 1);
    return x >= 0 && x <= width ? x : null;
  }

  toLatest(): void {
    const { viewState } = this.chart;
    if (viewState.held) {
      return;
    }
    viewState.toLatest();
    this.chart.invalidate();
  }

  deselect(): boolean {
    return this.chart.selection.lose();
  }

  pressed(...press: Parameters<ChartControls['pressed']>): void {
    this.deselect();
    for (const tell of [...this.presses]) {
      tell(...press);
    }
  }

  viewChanges(): number {
    return this.chart.viewState.changes;
  }

  areaAt(x: number, y: number): ChartArea {
    const layout = this.chart.layout();
    // A chart that could not be drawn has no axis, which would keep a swipe from the page.
    if (!layout) {
      return 'plot';
    }
    const {
      width,
      height,
      panes: [, extra],
    } = layout;
    const main = !extra || y < extra.top;
    if (x >= width) {
      return main ? 'price-axis' : 'pane-axis';
    }
    if (y >= height) {
      return 'time-axis';
    }
    return main ? 'plot' : 'pane';
  }
}
