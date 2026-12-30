/**
 * Where a price of the chart is drawn: `y(price)`. One at or below 0 has no height on a logarithm (`y` gives NaN). It
 * comes only from outside of the view or during a drag, and it is never left out: it lies just below the pane, at
 * `height + 1`.
 */
export function drawnY(pane: { readonly height: number; y(price: number): number }, price: number): number {
  const y = pane.y(price);
  return Number.isNaN(y) ? pane.height + 1 : y;
}
