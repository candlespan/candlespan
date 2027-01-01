import type { Frame, Layer } from '../module-types.ts';
import type { AxisLabel } from '../render/axis-labels.ts';
import type { PlacedText } from '../render/pane-painter.ts';
import { indexAtX, xOfIndex } from '../scale/view.ts';
import type { Bar, Theme } from '../types.ts';
import type { FrameLayout } from './frame-layout.ts';
import type { PaneSource } from './panes.ts';

/** What stands on the chart. Everything that has to match the picture starts from this and not from the newest data. */
export interface Drawn {
  readonly layout: FrameLayout;
  readonly panes: readonly PaneSource[]; // that were drawn, the main one first
  readonly layers: readonly (readonly Layer[])[]; // of each pane, in the order in which they were drawn
  readonly frames: readonly Frame[]; // one per pane, none without a visible bar
  readonly labels: readonly AxisLabel[]; // on the axes, in the order in which the layers drew them
  readonly texts: readonly PlacedText[]; // in the panes, in the same order
}

const measured = new WeakMap<object, () => number>();
// One function for all frames. V8 keeps a getter of an object longer than the object, and with it all that the getter
// can reach: that was the last chart with its bars, also after `destroy`.
const legendHeightOf = {
  enumerable: true,
  get(this: object) {
    return measured.get(this)!();
  },
};

/** Frozen: the layers of a pane share one. */
export function paneFrames(
  { view, width, visible, panes }: FrameLayout,
  look: {
    bars: readonly Bar[];
    theme: Theme;
    bodyWidth: number;
    wickWidth: number;
    legendHeight(pane: number): number;
  },
): readonly Frame[] {
  if (!visible) {
    return [];
  }
  const { bars, theme, bodyWidth, wickWidth, legendHeight } = look;
  return panes.map(({ height, axis }, i) => {
    const frame = {
      ...visible,
      bars,
      width,
      height,
      theme,
      barWidth: view.barWidth,
      bodyWidth,
      wickWidth,
      x: (index: number) => xOfIndex(view, width, bars.length, index),
      // Without an axis there is no place for a value, and shapes that are not finite are left out.
      y: (value: number) => (axis ? axis.y(value) : NaN),
      value: (y: number) => (axis ? axis.value(y) : NaN),
      // Never -0, which a test of a module would take for another number.
      index: (x: number) => Math.round(indexAtX(view, width, bars.length, x)) + 0,
    };
    // Only a module that asks for it needs a legend that is measured.
    measured.set(frame, () => legendHeight(i));
    return Object.freeze(Object.defineProperty(frame, 'legendHeight', legendHeightOf)) as Frame;
  });
}
