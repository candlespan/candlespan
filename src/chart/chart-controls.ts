/** `plot` and `price-axis` belong to the main pane, `pane` and `pane-axis` to those below it. */
export type ChartArea = 'plot' | 'pane' | 'price-axis' | 'pane-axis' | 'time-axis';

/** Everything input may do to a chart. Points and distances are CSS pixels from the top left of the chart. */
export interface ChartControls {
  panBy(dx: number, dy: number): number; // returns the part of dx applied, the data ends stop the rest
  zoomBy(x: number, factor: number): void; // factor > 1 widens the bars
  scalePrice(factor: number): void; // factor > 1 shows a wider price range
  keepPrices(): () => void; // brings back the price range of now: a pan can stop at the end of a scale
  resetPrice(): void;
  setCrosshair(point: { x: number; y: number } | null): void;
  moveCrosshair(bars: number): void; // the chart follows it. Without one it begins at the last bar in sight
  hasCrosshair(): boolean; // not one whose place is outside of the plot, as after a turn of the phone
  showsCrosshair(): boolean; // false if the page has turned it off
  plotWidth(): number; // without the value axis, 0 before the first frame
  lastBarX(): number | null; // null while the last bar is out of sight
  toLatest(): void;
  deselect(): boolean; // whether something of a module was selected
  /** One that nobody else has taken. */
  pressed(at: { readonly x: number; readonly y: number }, event: PointerEvent): void;
  viewChanges(): number; // grows whenever something pans, zooms or resets the time view
  areaAt(x: number, y: number): ChartArea;
}
