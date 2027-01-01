import type { HitList, Hold } from '../module-types.ts';
import type { Gesture } from './gesture.ts';
import { hitsAt, pointIn, whoGets, type Found, type Point, type Reached } from './hits.ts';
import type { Drawn } from './pane-frame.ts';
import type { HeldScale } from './panes.ts';

export type HitEnd =
  | 'pointer'
  | 'escape'
  | 'hidden'
  | 'covered'
  | 'symbol'
  | 'interval'
  | 'input'
  | 'picture'
  | 'taken'
  | 'module'
  | 'destroyed';

export interface HitGestureDependencies {
  drawn(): Drawn | null;
  hold(held: HeldScale | null): void;
  /** A drag begins. Its module may have nothing to draw. */
  dragged(): void;
  /** Calls `cancel` for what ends a hold and is no event of the pointer. Returns its end. */
  watch(cancel: (reason: HitEnd) => void): () => void;
  /** Several things, and nobody is picked. `asked`: what the pick is asked first. */
  choose(list: HitList, things: readonly Found[], asked: 'press' | 'menu'): void;
  /** Whether a menu has opened for this one, or it has shown its own. A point: for what lies above all hits, or for the place itself. */
  ask(at: Found | Point, isAbove?: boolean): boolean | undefined;
  /** Whether every place has a menu. */
  hasMenus(): boolean;
}

/** A pointer on a hit, until it is up. */
interface Press {
  readonly reached: Reached;
  readonly touch: boolean;
  unwatch?: () => void; // with `drag`: the scale is held until then
  dragged: boolean;
  hold: Hold | null; // while it is dragged
  edge: boolean; // of its last move
  moves: boolean; // while the `move` of `hold` runs
  ended: HitEnd | null; // the pointer may still be down
}

/** The pointer is gone, or nobody listens to it any more. After every other end it is still down. */
export const GONE: readonly HitEnd[] = ['pointer', 'input', 'destroyed'];

/** One of them: whatever is in reach is in one of the two. */
const inReach = ({ list, menu }: Reached): Found => (list[0] ?? menu[0])!;

/**
 * One press on what a module has drawn, from its start to its end. What `drag` returned gets exactly one of `release` and
 * `cancel`. Every function of a hit is foreign code, and may end the press before it returns.
 */
export class HitGesture implements Gesture {
  private readonly chart: HitGestureDependencies;
  private current: Press | null = null;
  private cancels = 0;

  constructor(chart: HitGestureDependencies) {
    this.chart = chart;
  }

  /** Something with `drag` is pressed or held, or was until the pointer is up: the page must not scroll. */
  grabs(): boolean {
    return Boolean(this.current?.reached.drag);
  }

  /** From the start of a drag until the pointer is up, also after a cancel: the chart does nothing with it. */
  takes(): boolean {
    return this.current !== null && (this.current.dragged || this.current.ended !== null);
  }

  /** Between the start of a drag and its end. */
  get holds(): boolean {
    return this.current !== null && this.current.dragged && this.current.ended === null;
  }

  /** Of a mouse that presses nothing. */
  cursorAt(point: Point): string | undefined {
    return this.reachedAt(point, false)?.cursor;
  }

  press(point: Point, touch: boolean): void {
    const cancels = this.cancels + 1; // with the next line
    this.cancel('pointer'); // the release of the one before got lost
    const reached = this.reachedAt(point, touch);
    // Who was cancelled or asked may have destroyed the chart: then nobody would end this press.
    if (!reached || cancels !== this.cancels) {
      return;
    }
    const press: Press = (this.current = {
      reached,
      touch,
      dragged: false,
      hold: null,
      edge: false,
      moves: false,
      ended: null,
    });
    if (!reached.drag) {
      return;
    }
    const { layer, axis } = reached.drag;
    this.chart.hold({ layer, axis });
    press.unwatch = this.chart.watch((reason) => this.cancel(reason));
  }

  /** The press became a drag. False: it is one of the chart. */
  drag(): boolean {
    const press = this.current;
    if (!press) {
      return false;
    }
    if (this.takes()) {
      return true;
    }
    const { drag } = press.reached;
    if (!drag) {
      this.current = null;
      return false;
    }
    press.dragged = true;
    this.chart.dragged();
    const hold = drag.hit.drag!(drag.at);
    if (press.ended) {
      hold.cancel(press.ended);
    } else {
      press.hold = hold;
    }
    return true;
  }

  move(point: Point): void {
    const press = this.current;
    if (!press?.hold) {
      return;
    }
    const here = pointIn(this.chart.drawn(), press.reached.drag!.layer, point, press.touch);
    if (!here) {
      return this.cancel('picture');
    }
    const { hold } = press;
    press.edge = here.edge;
    press.moves = true;
    hold.move(here);
    press.moves = false;
    // The scale has failed in there. Only now: the module may have written what it got from it, and has to put that back.
    if (press.ended === 'picture') {
      hold.cancel('picture');
    }
  }

  /**
   * Whether a hit has taken it, as a tap, as the end of a drag, or as a menu, or a menu or the list has opened. `rested`: a finger that was down for 500 ms.
   * Then `menu` is asked before `press`.
   */
  release(point: Point, rested = false): boolean {
    const press = this.current;
    if (!press) {
      return rested && this.menu(point);
    }
    this.current = null;
    if (press.ended) {
      return true;
    }
    const { reached, touch, dragged, edge } = press;
    const { layer } = dragged ? reached.drag! : (reached.press ?? inReach(reached));
    const here = pointIn(this.chart.drawn(), layer, point, touch);
    const hold = this.end(press, 'pointer');
    const { cancels } = this;
    if (!here) {
      hold?.cancel('picture');
    }
    // The value of the last move counts. If that was cut at the end of the scale, it must not pass for a chosen one.
    else if (dragged) {
      hold?.release({ ...here, edge: edge || here.edge });
    } else if (reached.list.length) {
      this.chart.choose(reached.asks!, reached.list, rested ? 'menu' : 'press');
    }
    // Also when the one that was asked has chosen another symbol, or has destroyed the chart.
    else if (rested && (this.offer(point, reached.menu) || cancels !== this.cancels)) {
      return true;
    } else if (reached.press) {
      reached.press.hit.press!(reached.press.at);
    } else {
      return false;
    }
    return true;
  }

  /** The right button. Whether a hit has taken it, or a menu or the list has opened. */
  menu(point: Point): boolean {
    const reached = this.reachedAt(point, false);
    if (!reached?.list.length) {
      return this.offer(point, reached?.menu ?? []);
    }
    this.chart.choose(reached.asks!, reached.list, 'menu');
    return true;
  }

  /** Whether a hit that a finger reaches has a menu, or one of ours or the list would open. */
  hasMenu(point: Point): boolean {
    const reached = this.reachedAt(point, true);
    return (
      this.chart.hasMenus() ||
      (reached !== null && (reached.list.length > 0 || reached.menu.some(({ hit }) => hit.menu)))
    );
  }

  cancel(reason: HitEnd): void {
    this.cancels++;
    const press = this.current;
    if (GONE.includes(reason)) {
      this.current = null;
    }
    const hold = press && this.end(press, reason);
    // `move` tells it of a scale that has failed in there, once it has returned.
    if (!press?.moves || reason !== 'picture') {
      hold?.cancel(reason);
    }
  }

  /** Null if nothing is there, or if one that was asked has changed the picture. */
  private reachedAt(point: Point, touch: boolean): Reached | null {
    const found = hitsAt(this.chart.drawn(), point, touch);
    if (!found.length) {
      return null;
    }
    const reached = whoGets(found);
    return pointIn(this.chart.drawn(), inReach(reached).layer, point, touch) && reached;
  }

  /** Asks one after the other whether it takes the menu, first and last the place itself. Who cancels the gesture is the last one. */
  private offer(point: Point, found: readonly Found[]): boolean {
    const { cancels } = this;
    return [point, ...found, point].some((at, i) => cancels === this.cancels && this.chart.ask(at, !i));
  }

  /** Returns the hold that has to hear of it. It is told last, and never of a second end. */
  private end(press: Press, reason: HitEnd): Hold | null {
    if (press.ended) {
      return null;
    }
    const { hold, unwatch } = press;
    press.ended = reason;
    press.hold = null;
    if (unwatch) {
      unwatch();
      this.chart.hold(null);
    }
    return hold;
  }
}
