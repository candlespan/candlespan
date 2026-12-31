import type { Frame, Hold, ModuleChart, PointerAt, TakenInput } from '../../module-types.ts';
import { pointInput } from '../../point-input.ts';
import { takes, type AnyTool } from '../tools/define.ts';
import type { DrawingPoint } from '../types.ts';
import { EMPTY, farFrom, isSamePlace, pointOf, type Draft } from './draft.ts';
import { inPane, type Scene } from './dragged.ts';
import { aimOf } from './magnet.ts';
import { drawnOn, simpler } from './freehand.ts';
import { priceStep, toTick } from './points.ts';
import { FINGER } from './strokes.ts';

export interface ByHandEvents {
  /** Of the last picture. `frame`: the one that a press was read from, if it is another one. Null before the first picture. */
  scene(frame?: Frame): Scene | null;
  /** Whether the magnet is on. */
  magnet(): boolean;
  changed(): void;
  /** Once, at the end. Null: the trader does not want it, or somebody else has taken the input. */
  done(points: readonly DrawingPoint[] | null): void;
}

/** The use of one tool, from its start to its last point or its end. */
export class ByHand {
  readonly tool: AnyTool;
  draft: Draft = EMPTY;
  /** Where the crosshair stands that the keys or a finger beside it have moved. */
  cross: DrawingPoint | null = null;
  private readonly chart: Pick<ModuleChart, 'notice' | 'text'>;
  private readonly on: ByHandEvents;
  private readonly taken: TakenInput;
  private isAimed = false; // by a finger, so its next tap counts at the crosshair
  private said: string | null = null; // above the prices

  constructor(chart: Pick<ModuleChart, 'takeInput' | 'notice' | 'text'>, tool: AnyTool, on: ByHandEvents) {
    this.chart = chart;
    this.tool = tool;
    this.on = on;
    this.taken = chart.takeInput(
      pointInput({
        move: (at) => {
          this.letGo();
          // Nothing holds a pen, so nothing says that it does.
          this.follow(at && { ...aimOf(at, on.magnet()), ...(tool.freehand && { magnet: 0 }) });
        },
        press: (at, frame) => this.press(at, frame),
        drag: (at, frame) => this.drag(at, frame),
        cancel: () => this.close(null),
      }),
    );
    this.say();
  }

  end(): void {
    this.taken.end();
    this.close(null);
  }

  /** It has enough points, and could have more. */
  get canFinish(): boolean {
    return takes(this.tool, this.draft.set.length);
  }

  /** With the points that are set. */
  finish(): void {
    if (!this.canFinish) {
      return;
    }
    this.taken.end();
    this.close(this.draft.set);
  }

  /** Takes the last point away, or the line of a pen that is still down. False: there is none. */
  back(): boolean {
    if (this.draft.pen) {
      this.drop();
      return true;
    }
    if (!this.draft.set.length) {
      return false;
    }
    this.draft = { ...this.draft, set: this.draft.set.slice(0, -1) };
    this.say();
    this.on.changed();
    return true;
  }

  /**
   * Moves the crosshair with the keys. It begins at the mouse, at the last point or at the last close.
   * shortcut: it stays in the picture, bring the bar into view once a module can move the chart.
   */
  moveCross(bars: number, steps: number): void {
    const scene = this.draft.pen ? null : this.on.scene();
    const from = scene && this.crossPlace(scene);
    if (!from) {
      return;
    }
    const { frame, places, series } = scene;
    const last = frame.index(frame.width - 1);
    const index = Math.max(frame.index(0), Math.min(last, from.index + bars));
    const price = steps
      ? toTick(from.price + steps * priceStep(from.price, frame, series), series.tickSize)
      : from.price;
    const y = frame.y(price);
    const time = places.timeOf(Math.max(0, index));
    if (time === null || !(y >= 0 && y <= frame.height)) {
      return;
    }
    this.aim({ time, price, interval: series.interval }, scene);
  }

  /** Enter. */
  setAtCross(): void {
    const { cross } = this;
    if (this.draft.pen) {
      return;
    }
    if (cross) {
      this.set(cross, undefined, true);
    } else if (this.draft.next) {
      this.set(this.draft.next, undefined, true);
    }
  }

  /** What comes next: a finger that has aimed has to tap, and a point can have a name. */
  say(): void {
    const { text } = this.chart;
    const name: string | undefined = this.tool.pointNames?.[this.draft.set.length];
    const next = name === undefined ? null : text('Next: {name}', { name: text(name) });
    this.tell(this.isAimed ? text('Tap anywhere to set the point') : next);
  }

  private tell(said: string | null): void {
    if (said !== this.said) {
      this.chart.notice(said);
    }
    this.said = said;
  }

  private follow(next: Draft['next']): void {
    this.draft = { ...this.draft, next };
    this.say();
    this.on.changed();
  }

  private press(at: PointerAt, frame: Frame): void {
    // A pen that does not move leaves nothing.
    if (this.tool.freehand) {
      return;
    }
    const aimed = at.touch && this.isAimed ? this.cross : null;
    this.letGo();
    if (at.touch && !aimed && this.isOnLast(at, frame)) {
      this.finish();
    } else {
      this.set(aimed ?? aimOf(at, this.on.magnet()), frame);
    }
    // A finger is nowhere once it is up.
    if (at.touch) {
      this.follow(null);
    }
  }

  /** As the first gesture of a mouse a drag draws the whole line. After the first point it moves the chart, so the second one can lie outside of the picture. */
  private drag(at: PointerAt, frame: Frame): Hold | null {
    if (this.tool.freehand) {
      return this.pen(at, frame);
    }
    if (at.touch) {
      return this.slide(at);
    }
    if (this.draft.set.length || this.tool.points !== 2) {
      return null;
    }
    this.letGo();
    const aim = (at: PointerAt) => aimOf(at, this.on.magnet());
    this.set(aim(at), frame);
    if (!this.draft.set.length) {
      return null;
    }
    return {
      move: (at) => this.follow(aim(at)),
      release: (at) => this.set(aim(at)),
      cancel: () => this.drop(),
    };
  }

  /** All that is not finished goes, and the tool stays on. */
  private drop(): void {
    this.draft = EMPTY;
    this.on.changed();
  }

  /** The whole line in one drag, also with a finger: it draws where it touches. Two fingers move the chart. */
  private pen(at: PointerAt, frame: Frame): Hold {
    this.letGo();
    const go = (at: PointerAt, frame?: Frame) => {
      const scene = this.on.scene(frame);
      const { pen } = this.draft;
      // An undo has taken the line away, and the button is still down.
      if (scene && pen) {
        this.draft = { ...EMPTY, pen: drawnOn(pen, at, scene) };
      }
      this.on.changed();
    };
    this.draft = { ...EMPTY, pen: [] };
    go(at, frame);
    return {
      move: (at) => go(at),
      release: (at) => {
        go(at);
        const scene = this.on.scene();
        const { pen } = this.draft;
        const points = scene && pen && simpler(pen, this.tool.maxPoints!, scene);
        if (!points || !takes(this.tool, points.length)) {
          return this.drop();
        }
        this.taken.end();
        this.close(points);
      },
      cancel: () => this.drop(),
    };
  }

  /** A finger that slides moves the crosshair the same way and never covers it. Two fingers move the chart. */
  private slide(start: PointerAt): Hold | null {
    const scene = this.on.scene();
    const from = scene && this.crossPlace(scene);
    if (!from) {
      return null;
    }
    const [x, y] = [scene.frame.x(from.index), scene.frame.y(from.price)];
    const before = this.cross;
    return {
      move: (at) => {
        const now = this.on.scene();
        // The price of a finger that lies still a few pixels beside the magnet has to be reached too: as near as with a mouse.
        const aim = aimOf({ ...at, x: x + at.x - start.x, y: y + at.y - start.y, touch: false }, this.on.magnet());
        const point = now && pointOf(aim, undefined, now);
        if (point) {
          this.aim(point, now);
        }
      },
      release: () => {
        this.isAimed = this.cross !== null;
        this.say();
      },
      // A second finger, or the browser has taken it. Nobody has aimed at where it was.
      cancel: () => {
        const now = this.on.scene();
        if (before && now) {
          return this.aim(before, now);
        }
        this.letGo();
        this.follow(null);
      },
    };
  }

  private crossPlace(scene: Scene): { readonly index: number; readonly price: number } | null {
    const { frame, places } = scene;
    const { set, next } = this.draft;
    const from = this.cross ?? (next && pointOf(next, set.at(-1), scene)) ?? set.at(-1);
    const place = from && places.indexOf(from.time, from.interval);
    const last = frame.bars[frame.to];
    const at =
      from && place ? { index: place.index, price: from.price } : last && { index: frame.to, price: last.close };
    if (!at) {
      return null;
    }
    // The last point can have left the picture meanwhile.
    const { x, y } = inPane({ x: frame.x(at.index), y: frame.y(at.price) }, frame);
    const isIn = x === frame.x(at.index) && y === frame.y(at.price);
    return isIn ? at : { index: frame.index(x), price: toTick(frame.value(y), scene.series.tickSize) };
  }

  private aim(point: DrawingPoint, { places }: Scene): void {
    const place = places.indexOf(point.time, point.interval);
    if (!place) {
      return;
    }
    this.cross = point;
    this.taken.cross({ index: place.index, value: point.price });
    this.follow(point);
  }

  /** The crosshair is at the pointer again. */
  private letGo(): void {
    if (!this.cross) {
      return;
    }
    this.cross = null;
    this.isAimed = false;
    this.taken.cross(null);
    this.say();
  }

  /** Whether a finger is on the mark of the last point, where a tap ends the drawing. The bar that it would go to can be farther away, or nearer. */
  private isOnLast(at: PointerAt, frame: Frame): boolean {
    const scene = this.on.scene(frame);
    return this.canFinish && scene !== null && farFrom(this.draft.set.at(-1)!, at, scene) < FINGER / 2;
  }

  /** `isExact`: with the keys, which never miss a place by a few pixels. */
  private set(at: NonNullable<Draft['next']>, frame?: Frame, isExact = false): void {
    const scene = this.on.scene(frame);
    const { set } = this.draft;
    const last = set.at(-1);
    const point = scene && pointOf(at, last, scene);
    if (!point) {
      return;
    }
    // Also the second click of a double click, or a second Enter.
    const isSame = isExact
      ? last?.time === point.time && last.price === point.price
      : last && isSamePlace(last, point, scene);
    if (isSame) {
      return this.finish();
    }
    const points = [...set, point];
    this.draft = { set: points, next: at };
    if (points.length < (this.tool.maxPoints ?? this.tool.points)) {
      this.say();
      return this.on.changed();
    }
    this.taken.end();
    this.close(points);
  }

  private close(points: readonly DrawingPoint[] | null): void {
    this.tell(null);
    this.on.done(points);
  }
}
