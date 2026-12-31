import type { ChartArea, ChartControls } from './chart-controls.ts';
import { chartPoint } from './chart-point.ts';
import { onControl } from './element.ts';
import type { Gesture } from './gesture.ts';
import type { HitGesture } from './hit-gesture.ts';
import type { Point } from './hits.ts';
import { listen } from './listen.ts';
import type { TakenInputs } from './taken-inputs.ts';

/** A press that moves less than this is a tap. */
const TAP_SLOP = 5;

/** A finger that is down for so many milliseconds has rested. */
const REST = 500;

/** What is left of a pinch pans, also on an axis. */
function panArea(area: ChartArea): ChartArea {
  return area === 'price-axis' ? 'plot' : area === 'pane-axis' ? 'pane' : area;
}

export interface PointerKinds {
  readonly drag: boolean;
  readonly pinch: boolean;
  readonly priceAxis: boolean;
}

export interface PointerInput {
  detach(): void;
  /** The crosshair was turned on or off, or a module has taken the input or given it back. A drag goes on. */
  refresh(): void;
}

/** What modules let a pointer press and drag. */
export interface PointerOwners {
  /** Who gets a press, or the mouse. A press belongs to that one until all pointers are up. */
  readonly gesture: Gesture;
  /** With a `gesture` every press is for a module now, and no menu opens. */
  readonly taken: Pick<TakenInputs, 'gesture' | 'isSecond'>;
  readonly hits: Pick<HitGesture, 'menu' | 'hasMenu'>;
}

/** Which fingers on the chart belong to the page. Up and down always scrolls it. */
function touchAction({ drag, pinch }: PointerKinds): string {
  if (drag) {
    return pinch ? 'pan-y' : 'pan-y pinch-zoom';
  }
  return pinch ? 'pan-x pan-y' : 'auto';
}

/**
 * Dragging, pinching, tapping and the crosshair of mouse, pen and touch. What is off stays with the page. `owners` get a
 * gesture before the chart does. They run code of modules, which may detach this.
 */
export function attachPointerInput(
  root: HTMLElement,
  controls: ChartControls,
  on: PointerKinds,
  owners: PointerOwners | null,
): PointerInput {
  // The pressed pointers that take part in the gesture, at most two.
  const pressed = new Map<number, Point>();
  let start: Point = { x: 0, y: 0 };
  let screen: Point = start; // the same place in the window: only the pointer moves it, not the page
  let origin: ChartArea = 'plot'; // where the gesture started, or where a pinch left one finger
  let moved = false;
  let downAt = 0; // for a finger that rests
  let tapped = [false, false]; // whether the last two presses were taps
  // What the drag ran past the end of the data, so that the bar is under the pointer again on the way back.
  let owed = 0;
  let panned: Point = { x: 0, y: 0 }; // how far the drag has moved the chart
  let backPrices = () => {}; // to the price range from before that
  let seen = 0; // the view changes as of the drag's last pan: after any other, nothing is owed or taken back
  let hover: Point | null = null; // where the cursor is
  let gesture: Gesture | undefined; // while a pointer is pressed, whose that is
  let detached = false;
  let leavePressed = () => {}; // the element that was pressed

  // Selection and the callout would start on a drag; the page around the chart keeps its own.
  Object.assign(root.style, { userSelect: 'none', webkitUserSelect: 'none' });
  root.style.setProperty('-webkit-tap-highlight-color', 'transparent');

  /** Whether a drag that starts here is for the chart. */
  const isOn = (area: ChartArea) => (area === 'price-axis' ? on.priceAxis : on.drag);

  const updateCursor = () => {
    // Something that is dragged keeps the cursor of its start.
    if (!hover || gesture?.grabs()) {
      return;
    }
    const own = pressed.size ? undefined : owners?.gesture.cursorAt(hover);
    const area = controls.areaAt(hover.x, hover.y);
    const cross = controls.showsCrosshair() && (area === 'plot' || area === 'pane');
    root.style.cursor = own ?? (cross ? 'crosshair' : area === 'price-axis' && on.priceAxis ? 'ns-resize' : '');
  };

  const refresh = () => {
    root.style.touchAction = owners?.taken.gesture ? 'none' : touchAction(on);
    updateCursor();
  };
  refresh();

  const beginPan = () => {
    owed = 0;
    panned = { x: 0, y: 0 };
    backPrices = controls.keepPrices();
  };

  const release = (id: number) => {
    if (!pressed.delete(id)) {
      return;
    }
    leavePressed();
    if (root.hasPointerCapture(id)) {
      root.releasePointerCapture(id);
    }
    const [left] = pressed.values();
    if (left) {
      origin = panArea(controls.areaAt(left.x, left.y));
    }
    // Whatever has not been released by now ends without a release.
    gesture?.cancel('pointer');
    if (!pressed.size) {
      gesture = undefined;
    }
  };

  const releaseAll = () => {
    for (const id of [...pressed.keys()]) {
      release(id);
    }
  };

  // From the first one on: that decides whether the browser scrolls the page.
  const touchmove = (event: TouchEvent) => {
    if (gesture?.grabs() || (on.priceAxis && origin === 'price-axis' && pressed.size)) {
      event.preventDefault();
    }
  };

  let isSecond = false; // the press that is on now
  /**
   * The second click of a double click for the last point of an input is for nobody. What has come over the plot since then
   * can already be used, for example a field that has the focus. A finger sends the click of its first tap only now, too.
   */
  const swallow = (event: MouseEvent) => {
    const now = !!owners?.taken.isSecond(chartPoint(root, event));
    isSecond = event.type === 'pointerdown' ? now : now || isSecond;
    // A key that presses a button has no `detail`. On the plot itself the page may listen.
    const isPress = event.type === 'pointerdown' || event.detail > 0;
    if (!isSecond || !isPress || event.composedPath().indexOf(root) < 2) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const down = (event: PointerEvent) => {
    // A first finger or button down means no other can still be: its release got lost.
    if (event.isPrimary) {
      releaseAll();
    }
    downAt = pressed.size ? Infinity : event.timeStamp; // two fingers never rest
    if (event.button !== 0 || pressed.size >= (on.pinch ? 2 : 1) || gesture?.takes() || onControl(event, root)) {
      return;
    }
    if (isSecond) {
      return;
    }
    if (event.pointerType !== 'touch') {
      root.focus({ preventScroll: true });
    }
    if (detached) {
      return; // by the page, which has heard of the focus, or by a module whose drag has ended
    }
    const point = chartPoint(root, event);
    if (!pressed.size) {
      start = point;
      screen = { x: event.clientX, y: event.clientY };
      origin = controls.areaAt(point.x, point.y);
      moved = false;
    } else {
      // A second finger makes it a pinch.
      gesture?.cancel('pointer');
      origin = panArea(origin);
      moved = true;
    }
    beginPan();
    pressed.set(event.pointerId, point);
    if (pressed.size === 1) {
      gesture = owners?.gesture;
      gesture?.press(point, event.pointerType === 'touch');
    }
    if (gesture?.grabs()) {
      // Once it is out of the page, its events do not reach the root any more, and in a shadow root only the window.
      const targets = [event.composedPath()[0]!, window];
      const leave = targets.map((each) => listen(each, { touchmove }, { capture: true, passive: false }));
      leavePressed = () => leave.forEach((each) => each());
    } else if (pressed.size === 1 && !isOn(origin)) {
      return;
    }
    try {
      root.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone, or the chart was destroyed by a handler before this one.
    }
  };

  /** The panes below the main one scale on their own, so there only the time moves. A range that the page has fixed stays with it. */
  const pan = (dx: number, dy: number) => controls.panBy(dx, origin === 'pane' || !on.priceAxis ? 0 : dy);

  const pinch = (id: number, point: Point) => {
    const [other] = [...pressed].filter(([key]) => key !== id).map(([, value]) => value);
    const before = pressed.get(id)!;
    const distance = (a: Point) => Math.hypot(a.x - other!.x, a.y - other!.y);
    const middle = (point.x + other!.x) / 2;
    if (on.drag) {
      pan((point.x - before.x) / 2, (point.y - before.y) / 2);
    }
    // Fingers on top of each other have no meaningful distance.
    if (distance(before) > 10 && distance(point) > 10) {
      controls.zoomBy(middle, distance(point) / distance(before));
    }
  };

  const drag = (id: number, point: Point, event: PointerEvent) => {
    // Until it is clearly a drag nothing moves, then it moves by the whole way, so the bar stays under the pointer.
    if (!moved && Math.hypot(event.clientX - screen.x, event.clientY - screen.y) < TAP_SLOP) {
      return;
    }
    const before = moved ? pressed.get(id)! : start;
    moved = true;
    if (gesture?.drag()) {
      return gesture.move(point);
    }
    if (origin === 'pane-axis' || !isOn(origin)) {
      return;
    }
    // Dragging down squeezes the candles: a wider price range.
    if (origin === 'price-axis') {
      controls.scalePrice(Math.exp((point.y - before.y) / 200));
      return;
    }
    if (controls.viewChanges() !== seen) {
      beginPan();
    }
    const wanted = owed + point.x - before.x;
    const dy = point.y - before.y;
    const applied = pan(wanted, dy);
    owed = wanted - applied;
    panned = { x: panned.x + applied, y: panned.y + dy };
    seen = controls.viewChanges();
  };

  const move = (event: PointerEvent) => {
    // On the way to a button, one that moves with the crosshair or with the values of its row must stay where it is.
    if (!pressed.size && onControl(event, root)) {
      return;
    }
    // Hidden under the pointer. Without a size there are no places, and a pan by infinity would lose the bars for good.
    const { width, height } = root.getBoundingClientRect();
    if (!width || !height) {
      gesture?.cancel('picture'); // first, or a hit would hear of the pointer
      return releaseAll();
    }
    const point = chartPoint(root, event);
    const id = event.pointerId;
    // The release can get lost, for example to a menu.
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
      release(id);
    }
    if (pressed.has(id)) {
      if (pressed.size === 2) {
        pinch(id, point);
      } else {
        drag(id, point, event);
      }
      if (pressed.has(id)) {
        pressed.set(id, point); // a module may have ended it
      }
    }
    if (event.pointerType === 'touch') {
      return;
    }
    hover = point;
    controls.setCrosshair({ x: point.x, y: point.y });
    if (pressed.size) {
      return;
    }
    updateCursor();
    owners?.gesture.over?.(point);
  };

  const up = (event: PointerEvent) => {
    if (!pressed.has(event.pointerId)) {
      return;
    }
    const point = chartPoint(root, event);
    const rested = event.pointerType === 'touch' && !moved && event.timeStamp - downAt >= REST;
    const taken = gesture?.release(point, rested);
    release(event.pointerId);
    if (pressed.size) {
      return;
    }
    tapped = [tapped[1]!, !moved];
    const foundNothing = !taken && !moved && ['plot', 'pane'].includes(controls.areaAt(point.x, point.y));
    if (event.pointerType === 'touch') {
      // Nobody would know what the tap was for once a crosshair that is off is on again.
      if (foundNothing && controls.showsCrosshair()) {
        controls.setCrosshair(controls.hasCrosshair() ? null : { x: point.x, y: point.y });
      }
    } else {
      const isOutside = point.x < 0 || point.y < 0 || point.x > root.clientWidth || point.y > root.clientHeight;
      if (isOutside) {
        controls.setCrosshair(null);
      }
      // The chart has moved under it.
      if (moved && !taken) {
        owners?.gesture.over?.(isOutside ? null : point);
      }
    }
    // Last, because it runs code of a module. Not with `input: false`, where no click is for the chart.
    if (foundNothing && owners) {
      controls.pressed(point, event);
    }
  };

  const lost = (event: PointerEvent) => release(event.pointerId);

  /** The browser scrolls the page with a swipe up or down, and tells it only some pixels after the chart has begun to pan. */
  const cancelled = (event: PointerEvent) => {
    const isUpright = Math.abs(panned.y) > Math.abs(panned.x + owed);
    if (pressed.has(event.pointerId) && isUpright && controls.viewChanges() === seen) {
      pan(-panned.x, 0);
      backPrices();
    }
    lost(event);
  };

  const detach = [
    listen(root, { pointerdown: swallow, mousedown: swallow, click: swallow, dblclick: swallow }, { capture: true }),
    listen(root, {
      pointerdown: down,
      pointermove: move,
      pointerup: up,
      pointercancel: cancelled,
      // Preventing this, not pointerdown, keeps mousedown for the host's menus and still stops selection.
      mousedown: (event) => {
        const point = chartPoint(root, event);
        const isDrag =
          event.button === 0 &&
          !onControl(event, root) &&
          (gesture?.grabs() || isOn(controls.areaAt(point.x, point.y)));
        // Or the browser gives the chart the focus.
        if (isDrag || isSecond) {
          event.preventDefault();
        }
      },
      contextmenu: (event) => {
        // A long press sends it with the finger still down, or after it. The menu is asked when the finger goes up.
        const isTouch = (event as PointerEvent).pointerType === 'touch';
        const dragged = pressed.size > 0 && moved;
        if (!isTouch) {
          releaseAll();
        }
        if (!owners || onControl(event, root)) {
          return;
        }
        const point = chartPoint(root, event);
        // Not the menu key, which has no place. On a Mac the left button with ctrl is the right one.
        const isRight = !dragged && (event.button === 2 || event.ctrlKey);
        const { hits, taken } = owners;
        if (taken.gesture || (isTouch ? hits.hasMenu(point) : isRight && hits.menu(point))) {
          event.preventDefault();
        }
      },
      pointerleave: (event) => {
        if (event.pointerType === 'touch') {
          return;
        }
        controls.setCrosshair(null);
        if (!pressed.size) {
          owners?.gesture.over?.(null);
        }
      },
      dblclick: (event) => {
        const point = chartPoint(root, event);
        // Two quick drags also make a double-click.
        const scales = on.priceAxis && controls.areaAt(point.x, point.y) === 'price-axis';
        if (scales && tapped[0] && tapped[1] && !onControl(event, root)) {
          controls.resetPrice();
        }
      },
    }),
    // On the window: that of a chart that is moved in the page does not come through the root.
    listen(window, { blur: releaseAll, lostpointercapture: lost }),
    // Not passive: `touch-action: pan-y` would hand a swipe on the price axis to the page.
    listen(root, { touchmove }, { passive: false }),
  ];
  return {
    refresh,
    detach() {
      detached = true;
      releaseAll();
      root.style.cursor = '';
      detach.forEach((each) => each());
    },
  };
}
