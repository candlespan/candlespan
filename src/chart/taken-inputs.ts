import type { Clock } from '../clock.ts';
import type { AttachedModule } from '../host/attached-module.ts';
import { guardHold } from '../host/guard-hit.ts';
import type { InputChart, InputGesture, InputRules, TakenInput } from '../module-types.ts';
import type { HitEnd } from './hit-gesture.ts';
import type { Point } from './hits.ts';

/** The second click of a double click comes within so many milliseconds, and this close to the first one. */
const DOUBLE_CLICK = 500;
const NEAR = 24; // CSS pixels

export interface TakenInputsDependencies {
  readonly input: Omit<InputChart, 'run' | 'guard'>;
  isClosed(): boolean; // nobody can take it
  /** Before a new input counts: what is dragged and selected ends, and so does the crosshair of a tap. Runs code of modules. */
  clear(): void;
  /** The input has come or gone. */
  changed(): void;
  after: Clock['after'];
}

/**
 * A module has taken the input: every press in the main pane is for its rules, and no hit is asked. One module at a time,
 * the newest wins. What the rules make of a press is up to them, but when the input ends is said here.
 */
export class TakenInputs {
  private readonly chart: TakenInputsDependencies;
  private own: { readonly gesture: InputGesture; end(reason: string, told?: boolean): void } | null = null;
  private calls = 0; // of `take`
  private up: Point | null = null; // while the input hears where the pointer went up
  private last: Point | null = null; // where that has ended an input, while the second click of a double click may come
  private rested = () => {}; // stops the time for that

  constructor(chart: TakenInputsDependencies) {
    this.chart = chart;
  }

  /** Whether a press here is the second click of a double click for the last point. What lies there may be an order. */
  isSecond({ x, y }: Point): boolean {
    return this.last !== null && Math.hypot(x - this.last.x, y - this.last.y) < NEAR;
  }

  /** The rules are code of the module. If one of their functions throws, the module is out, which ends the input. */
  take(rules: InputRules, module: Pick<AttachedModule, 'left' | 'run' | 'open' | 'guard'>): TakenInput {
    const { chart } = this;
    const call = ++this.calls;
    let given!: InputGesture;
    const make = () => {
      given = rules({
        ...chart.input,
        run: (call) => void module.run(call),
        guard: (drag) => guardHold(drag, () => !module.left, module),
      });
    };
    let isOver = module.left || !module.run(make);
    // After a failure it says yes to everything, so the pointer that is still down does nothing.
    const gesture = new Proxy({} as InputGesture, {
      get:
        (_, name: keyof InputGesture) =>
        (...args: never[]) => {
          let answer: unknown = name === 'crossOn' ? undefined : true;
          if (name === 'release') {
            this.up = args[0]!;
          }
          if (!module.left) {
            module.run(() => void (answer = (given[name] as (...args: never[]) => unknown)(...args)));
          }
          // Not after a call that it has made in there.
          if (name === 'release') {
            this.up = null;
          }
          return answer;
        },
    });
    /** The input hears of it last: it may take the input again. */
    const end = (reason: string, told = true) => {
      if (isOver) {
        return;
      }
      isOver = true;
      module.open.delete(end);
      const { up } = this;
      if (this.own === own) {
        this.own = null;
        chart.input.hold(false);
        if (up) {
          this.rest(up);
        }
        chart.changed();
      }
      module.run(() => given.end(reason, told));
    };
    const own = { gesture, end };
    if (!isOver) {
      module.open.add(end);
      if (!chart.isClosed()) {
        this.drop('taken');
        chart.clear();
      }
      // Somebody who has heard of it may have taken it again, or closed it. The input hears of that after this call.
      const lost = chart.isClosed() ? 'input' : call !== this.calls && 'taken';
      if (lost) {
        queueMicrotask(() => end(lost));
      } else if (!isOver) {
        this.own = own;
        chart.changed();
      }
    }
    return {
      end: () => end('taken', false),
      cross: (at) => {
        if (!isOver) {
          gesture.cross(at);
        }
      },
    };
  }

  /** Who gets a press, or the mouse. Null: nobody has taken it. */
  get gesture(): InputGesture | null {
    return this.own && this.own.gesture;
  }

  /** Ends what is pressed or held, and the input goes on. An Escape without any of that ends the input. */
  cancel(reason: HitEnd): void {
    if (!this.gesture?.cancel(reason) && reason === 'escape') {
      this.drop(reason);
    }
  }

  /** Ends what is held, then the input. */
  drop(reason: HitEnd): void {
    this.own?.end(reason);
    if (reason === 'destroyed') {
      this.rested();
    }
  }

  private rest(point: Point): void {
    this.rested();
    this.last = point;
    this.rested = this.chart.after(DOUBLE_CLICK, () => {
      this.last = null;
    });
  }
}
