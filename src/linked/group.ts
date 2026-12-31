import type { ChartState, Interval } from '../types.ts';

/** What a trader can set for one chart: what it shares with the others. */
export interface LinkedSettings {
  symbol: boolean;
  interval: boolean;
  crosshair: boolean;
}

type Shared = 'symbol' | 'interval';
const SHARED = ['symbol', 'interval'] as const;

export interface Member {
  state(): ChartState;
  links(): Readonly<LinkedSettings>;
  update(changes: { symbol?: string; interval?: Interval }): void;
  /** A page hears of a change right now. */
  isTelling(): boolean;
  hold(run: () => void): void;
  /** Calls `told` of the group, once all charts have their change. */
  tell(): void;
  /** What this chart has now: whether it is the active one of several. */
  show(isActive: boolean, isFramed: boolean): void;
}

/** The charts that share something, and which of them is the active one. */
export class Group {
  readonly members: Member[] = [];
  active: Member | null = null;
  /** What the linked charts have, also while there is none. */
  private readonly shared: { symbol?: string; interval?: Interval } = {};
  private readonly last = new WeakMap<Member, Pick<ChartState, Shared>>();
  private isQuiet = false;
  /** How many uses have begun, and which of them has made its chart the active one. */
  private begun = 0;
  private newest = 0;

  join(member: Member): void {
    this.members.push(member);
    this.active ??= member;
    this.follow(member);
    this.draw();
    member.tell();
  }

  leave(member: Member): void {
    this.members.splice(this.members.indexOf(member), 1);
    if (this.active === member) {
      this.active = this.members[0] ?? null;
    }
    this.draw();
    member.tell();
  }

  /** What it returns makes it the active one, unless a use that has begun later was one. */
  beginUse(member: Member): () => void {
    const at = ++this.begun;
    return () => {
      if (at < this.newest) {
        return;
      }
      this.newest = at;
      this.activate(member);
    };
  }

  use(member: Member): void {
    this.beginUse(member)();
  }

  private activate(member: Member): void {
    if (this.active === member || !this.members.includes(member)) {
      return;
    }
    this.active = member;
    this.draw();
    member.tell();
  }

  /** The state of a chart is another one. What a chart changes while it is told goes to nobody, or two pages could answer each other for ever. */
  changed(member: Member): void {
    const { symbol, interval } = member.state();
    const before = this.last.get(member);
    this.last.set(member, { symbol, interval });
    if (before && !this.isQuiet && !member.isTelling()) {
      const changes = {
        ...(before.symbol !== symbol && member.links().symbol && { symbol }),
        ...(before.interval !== interval && member.links().interval && { interval }),
      };
      if (Object.keys(changes).length) {
        this.tell(member, changes);
      }
    }
    if (member === this.active) {
      member.tell();
    }
  }

  /** What a chart shares can be more now: then it takes what the others have. */
  follow(member: Member): void {
    const links = member.links();
    const own = member.state();
    const changes: { symbol?: string; interval?: Interval } = {};
    for (const key of SHARED) {
      if (!links[key]) {
        continue;
      }
      // The first one says what the others get.
      if (this.shared[key] === undefined) {
        Object.assign(this.shared, { [key]: own[key] });
      } else if (this.shared[key] !== own[key]) {
        Object.assign(changes, { [key]: this.shared[key] });
      }
    }
    if (Object.keys(changes).length) {
      this.quietly(() => member.update(changes));
    }
  }

  /** As if somebody had chosen it in the active chart. */
  set(changes: { symbol?: string; interval?: Interval }): void {
    if (this.active) {
      this.active.update(changes);
    } else {
      Object.assign(this.shared, changes);
    }
  }

  private tell(from: Member, changes: { symbol?: string; interval?: Interval }): void {
    Object.assign(this.shared, changes);
    // From inside of the change, so the page of the first chart waits too.
    from.hold(() =>
      this.quietly(() => {
        for (const each of [...this.members]) {
          if (each === from || !this.members.includes(each)) {
            continue;
          }
          const links = each.links();
          const own = Object.fromEntries(Object.entries(changes).filter(([key]) => links[key as Shared]));
          if (Object.keys(own).length) {
            each.update(own);
          }
        }
      }),
    );
  }

  private quietly(run: () => void): void {
    const before = this.isQuiet;
    this.isQuiet = true;
    try {
      run();
    } finally {
      this.isQuiet = before;
    }
  }

  private draw(): void {
    const isFramed = this.members.length > 1;
    for (const each of [...this.members]) {
      each.show(each === this.active, isFramed && each === this.active);
    }
  }
}
