import type { Clock } from '../../clock.ts';
import type { Frame, Hold, ModuleChart, PointerAt, TakenInput } from '../../module-types.ts';
import { pointInput } from '../../point-input.ts';
import type { ShownText } from '../../text.ts';
import { countFirst } from '../../time/count.ts';
import type { ActiveItem } from '../active-list.ts';
import type { Range } from './ranges.ts';
import { steps } from './texts.ts';

/** The second click of a double click, in milliseconds, is no second bar. */
const DOUBLE = 400;

const NOTHING: Hold = { move() {}, release() {}, cancel() {} };

const ARROWS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 };

export interface PickedTimes {
  readonly from: number;
  readonly to?: number;
}

export interface PickingHost extends Pick<ModuleChart, 'takeInput'> {
  readonly clock: Clock;
  /** The last picture. */
  frame(): Frame | null;
  /** The draft is another one. */
  changed(): void;
  /** `item` with these bars, for the picture. */
  placed(item: ActiveItem, times: PickedTimes | null): ActiveItem;
  /** For a screen reader: the keys have moved the crosshair to this bar, or set a point. */
  crosshair(time: number, price: number): void;
  said(what: ShownText): void;
}

interface Session {
  readonly item: ActiveItem;
  /** How many bars there are to pick. */
  readonly count: 1 | 2;
  readonly taken: TakenInput;
  readonly done: (times: PickedTimes) => void;
  /** When the first one opened, and when it was set. */
  first: { readonly time: number; readonly at: number } | null;
  /** The bar under the pointer or the crosshair. */
  time: number | null;
  /** The crosshair stands where a finger or the keys have moved it. */
  isAimed: boolean;
}

/** The bars of a study, by a mouse, a finger or the keys. Meanwhile it is shown as it would be, and nothing is stored before the end. */
export class Picking {
  /** Takes the place of the study with its key, or is a new one. */
  draft: ActiveItem | null = null;
  private session: Session | null = null;
  /** The drag of an end, another object for each. */
  private held: object | null = null;
  private readonly host: PickingHost;

  constructor(host: PickingHost) {
    this.host = host;
  }

  /** Of the study whose bars are picked now. */
  get key(): string | null {
    return this.session?.item.key ?? null;
  }

  /** What the trader has to do next. */
  get says(): ShownText {
    const { session } = this;
    if (session?.isAimed === true && this.isTouched) {
      return { text: 'Tap anywhere to set the point' };
    }
    return { text: session?.first ? steps.pickLast : steps.pickFirst };
  }
  private isTouched = false;

  start(item: ActiveItem, count: 1 | 2, done: Session['done']): void {
    this.end();
    const taken = this.host.takeInput(
      pointInput({
        move: (at, frame) => this.move(at && barAt(frame, at.index)),
        press: (at, frame) => this.press(at, frame),
        drag: (at, frame) => this.drag(at, frame),
        cancel: () => this.finish(),
      }),
    );
    this.session = { item, count, taken, done, first: null, time: null, isAimed: false };
    this.isTouched = false;
    this.show();
  }

  /** What is held is let go, too. */
  end(): void {
    if (this.held) {
      this.draft = this.held = null;
    }
    this.session?.taken.end();
    this.finish();
  }

  /** Whether a key of the chart was for it. */
  pressed({ key, shiftKey, repeat, altKey, ctrlKey, metaKey }: KeyboardEvent): boolean {
    if (!this.session || altKey || ctrlKey || metaKey) {
      return false;
    }
    const step = ARROWS[key];
    if (step !== undefined) {
      this.moveCross(step * (shiftKey ? 10 : 1));
    } else if (key !== 'Enter') {
      return false;
    } else if (!repeat) {
      this.set(this.session.time ?? this.newest());
    }
    return true;
  }

  private newest(): number | undefined {
    const frame = this.host.frame();
    return frame ? barAt(frame, frame.to)?.time : undefined;
  }

  /** The crosshair begins at the newest bar in view. shortcut: it stays in the picture, bring the bar into view once keys pick bars out of sight. */
  moveCross(bars: number): void {
    const [{ session }, frame] = [this, this.host.frame()];
    if (!session || !frame?.bars.length) {
      return;
    }
    const now = session.time === null ? frame.to : placeOf(frame, session.time);
    this.aim(frame, Math.max(frame.from, Math.min(frame.to, now + bars)));
    const { time, close } = barAt(frame, placeOf(frame, session.time!))!;
    this.host.crosshair(time, close);
  }

  /** A drag of one end of `range`, or of both. `done` gets the new times. */
  hold(item: ActiveItem, range: Range, grip: 'from' | 'to' | 'both', start: PointerAt, done: Session['done']): Hold {
    const frame = this.host.frame();
    const pressed = frame && barAt(frame, start.index);
    if (this.session || !frame || !pressed) {
      return NOTHING;
    }
    const [from, to] = [frame.bars[range.from]!.time, frame.bars[range.to]!.time];
    const isOne = item.entry.id !== 'fixed';
    let times: PickedTimes | null = null;
    const held = (this.held = {});
    /** The chart can have gone to another symbol or layout, where the bars are other ones. */
    const drop = (): boolean => {
      if (this.held !== held) {
        return false;
      }
      this.held = this.draft = null;
      return true;
    };
    return {
      move: (at) => {
        if (this.held !== held) {
          return;
        }
        const now = this.host.frame()!;
        const bar = barAt(now, at.index)!;
        if (isOne) {
          times = { from: bar.time };
        } else if (grip === 'both') {
          const [first, last] = [placeOf(now, from), placeOf(now, to)];
          const by = Math.max(-first, Math.min(now.bars.length - 1 - last, at.index - placeOf(now, pressed.time)));
          times = { from: now.bars[first + by]!.time, to: now.bars[last + by]!.time };
        } else {
          times = inOrder(grip === 'from' ? to : from, bar.time);
        }
        this.draft = this.host.placed(item, times);
        this.host.changed();
      },
      release: () => {
        if (!drop()) {
          return;
        }
        if (times) {
          done(times);
        }
        this.host.changed();
      },
      cancel: () => {
        if (drop()) {
          this.host.changed();
        }
      },
    };
  }

  private move(bar: { readonly time: number } | null): void {
    const { session } = this;
    if (!session) {
      return;
    }
    this.letGo();
    session.time = bar?.time ?? null;
    this.show();
  }

  private press(at: PointerAt, frame: Frame): void {
    const { session } = this;
    const aimed = at.touch && session?.isAimed ? session.time : null;
    this.letGo();
    this.set(aimed ?? barAt(frame, at.index)?.time);
    if (at.touch && this.session) {
      this.session.time = null;
      this.show();
    }
  }

  /** As the first gesture of a mouse a drag picks both ends. A finger moves the crosshair the same way, and never covers it. */
  private drag(at: PointerAt, frame: Frame): Hold | null {
    const { session } = this;
    if (!session) {
      return null;
    }
    if (at.touch) {
      return this.slide(at, session);
    }
    if (session.first || session.count === 1) {
      return null;
    }
    const cancel = () => {
      if (this.session !== session) {
        return;
      }
      session.first = null;
      this.show();
    };
    this.set(barAt(frame, at.index)?.time);
    return {
      move: (at) => this.move(barAt(this.host.frame()!, at.index)),
      release: (at) => this.set(barAt(this.host.frame()!, at.index)?.time, true),
      cancel,
    };
  }

  private slide(start: PointerAt, session: Session): Hold | null {
    const frame = this.host.frame();
    if (!frame?.bars.length) {
      return null;
    }
    const before = session.time;
    const x = frame.x(session.time === null ? frame.to : placeOf(frame, session.time));
    return {
      move: (at) => {
        const now = this.host.frame()!;
        this.aim(now, Math.max(now.from, Math.min(now.to, now.index(x + at.x - start.x))));
      },
      release: () => {
        this.isTouched = true;
        this.show();
      },
      cancel: () => {
        this.letGo();
        session.time = before;
        this.show();
      },
    };
  }

  private aim({ bars }: Frame, index: number): void {
    const session = this.session!;
    const { time, close } = bars[index]!;
    session.time = time;
    session.isAimed = true;
    session.taken.cross({ index, value: close });
    this.show();
  }

  /** The crosshair is at the pointer again. */
  private letGo(): void {
    const { session } = this;
    if (!session?.isAimed) {
      return;
    }
    session.isAimed = this.isTouched = false;
    session.taken.cross(null);
  }

  private set(time: number | undefined, isDrag = false): void {
    const { session, host } = this;
    if (!session || time === undefined) {
      return;
    }
    const { first, count, done, taken } = session;
    if (!first && count === 2) {
      session.first = { time, at: host.clock.now() };
      host.said({ text: steps.pickLast });
      return this.show();
    }
    if (first?.time === time && (isDrag || host.clock.now() - first.at < DOUBLE)) {
      return;
    }
    taken.end();
    this.finish();
    done(first ? inOrder(first.time, time) : { from: time });
  }

  private show(): void {
    const { session, host } = this;
    if (!session) {
      return;
    }
    const { item, first, time } = session;
    const end = time ?? first?.time;
    this.draft = host.placed(
      item,
      end === undefined ? null : session.count === 1 ? { from: end } : inOrder(first?.time ?? end, end),
    );
    host.changed();
  }

  private finish(): void {
    if (!this.session) {
      return;
    }
    this.session = this.draft = null;
    this.host.changed();
  }
}

const inOrder = (one: number, other: number): PickedTimes => ({ from: Math.min(one, other), to: Math.max(one, other) });

/** The nearest one that is loaded. */
const barAt = ({ bars }: Frame, index: number) => bars[Math.max(0, Math.min(bars.length - 1, index))] ?? null;

/** Its bar, or the next one if it has gone. */
const placeOf = ({ bars }: Frame, time: number) =>
  Math.min(
    bars.length - 1,
    countFirst(bars.length, (i) => bars[i]!.time < time),
  );
