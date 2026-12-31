import type { ChartControls } from './chart-controls.ts';
import { chartPoint } from './chart-point.ts';
import { listen } from './listen.ts';

const LINE = 33; // pixels: a notch of 3 lines then counts like one of 100 pixels
const MAX_ZOOM = 0.25; // of one event, as a power of e
const SWIPE_GAP = 200; // ms without events that ends a swipe

export interface WheelKinds {
  readonly wheel: boolean;
  readonly pinch: boolean;
  readonly priceAxis: boolean;
}

/**
 * Mouse wheel and trackpad: up and down zooms, sideways pans, pinch (ctrl) zooms. What is off stays with the page, which
 * scrolls or zooms then.
 */
export function attachWheelInput(root: HTMLElement, controls: ChartControls, on: WheelKinds): () => void {
  // The browser scrolls the page later if it has to ask a listener first.
  if (!on.wheel && !on.pinch) {
    return () => {};
  }
  let sideways = false;
  let last = -Infinity;

  const wheel = (event: WheelEvent) => {
    if (!(event.ctrlKey ? on.pinch : on.wheel)) {
      return;
    }
    const unit = event.deltaMode === 1 ? LINE : event.deltaMode === 2 ? root.clientHeight : 1;
    const point = chartPoint(root, event);
    // A swipe keeps its direction, so that a diagonal one does not both pan and zoom.
    if (event.timeStamp - last > SWIPE_GAP) {
      sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    }
    last = event.timeStamp;
    const pans = sideways && !event.ctrlKey;
    const onAxis = !pans && controls.areaAt(point.x, point.y) === 'price-axis';
    const scales = onAxis && on.priceAxis;
    // A pinch zooms there instead, as two fingers on a touch screen do.
    if (onAxis && !scales && !event.ctrlKey) {
      return;
    }
    // Neither scrolls the page nor, with ctrl, zooms it.
    event.preventDefault();
    if (pans) {
      return void controls.panBy(-event.deltaX * unit * point.scale, 0);
    }
    // A trackpad pinch comes as ctrl with small deltas.
    const power = -event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002);
    const factor = Math.exp(Math.max(-MAX_ZOOM, Math.min(MAX_ZOOM, power)));
    if (scales) {
      controls.scalePrice(1 / factor);
    } else {
      controls.zoomBy(point.x, factor);
    }
  };

  return listen(root, { wheel }, { passive: false });
}
