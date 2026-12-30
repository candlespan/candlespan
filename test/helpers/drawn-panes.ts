import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import { paneFrames, type Drawn } from '../../src/chart/pane-frame.ts';
import type { Layer } from '../../src/module-types.ts';
import { PriceAxis, type PriceRange } from '../../src/scale/price-axis.ts';
import { PRICES } from '../../src/scale/scale-in-use.ts';
import { bar } from './bars.ts';
import { themeOf } from './fake-module.ts';

interface DrawnPanes {
  main?: readonly Layer[];
  own?: readonly Layer[]; // of the pane below it
  top?: number; // of that pane
  range?: PriceRange | null; // of that pane
}

/** A plot of 400 by 300 with the prices 0 to 300, and a pane of 100 below it with the values 0 to 100. */
export function drawnPanes({ main = [], own = [], top = 300, range = { min: 0, max: 100 } }: DrawnPanes = {}): Drawn {
  const axis = new PriceAxis({ min: 0, max: 300 }, 300);
  const first = { top: 0, height: 300, axis, ticks: [], format: String };
  const second = { ...first, top, height: 100, axis: range && new PriceAxis(range, 100) };
  const layout: FrameLayout = {
    view: { barWidth: 10, rightOffset: 2 },
    width: 400,
    height: 400,
    visible: { from: 0, to: 0 },
    timeTicks: [],
    panes: [first, second],
    auto: axis.range,
    scale: PRICES,
  };
  const look = { bars: [bar(0)], theme: themeOf('#000000'), bodyWidth: 7, wickWidth: 1, legendHeight: () => 0 };
  const inFront = ({ order }: Layer) => ['below', 'above', 'front'].indexOf(order ?? 'above');
  const layers = [main, own].map((each) => [...each].sort((a, b) => inFront(a) - inFront(b)));
  return {
    layout,
    panes: [{ layers: main }, { layers: own }],
    layers,
    frames: paneFrames(layout, look),
    labels: [],
    texts: [],
  };
}
