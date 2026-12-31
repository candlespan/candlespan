import type { ModuleChart, Owner } from '../module-types.ts';
import type { IndicatorDefinition } from './define.ts';

/** What the menu shows of an indicator, and of what else can be picked there. */
export type MenuEntry = Pick<IndicatorDefinition, 'id' | 'name' | 'description' | 'keywords' | 'icon' | 'group'>;

/** Another module of this package, whose things a trader finds in the menu of `indicators` too. */
export interface Guest {
  readonly entries: readonly MenuEntry[];
  pick(id: string): void;
}

interface Seats {
  guest: Guest | null;
  /** The `indicators` that have a menu on this chart. */
  host: object | null;
}

interface Meeting extends Seats {
  readonly listeners: Set<() => void>;
}

const meetings = new WeakMap<Owner, Meeting>();

export interface Seat<Role extends keyof Seats> extends Readonly<Seats> {
  /** The other one hears of it. */
  take(own: Seats[Role]): void;
  /** Not from another one that has come in its place. */
  leave(): void;
}

/**
 * Where `indicators` and its guest find each other, whichever comes first: all modules of a chart have the same `scope()`. With another
 * symbol that is another one, and whoever hears of it first takes the meeting along. `changed` hears of the other one.
 */
export function meetIn<Role extends keyof Seats>(
  role: Role,
  { scope, watch }: Pick<ModuleChart, 'scope' | 'watch'>,
  changed: () => void,
): Seat<Role> {
  let found: Meeting | undefined;
  watch(() => {
    const at = scope();
    found = meetings.get(at) ?? found ?? { guest: null, host: null, listeners: new Set() };
    meetings.set(at, found);
  });
  const meeting = found!;
  meeting.listeners.add(changed);
  const seats: Seats = meeting;
  let mine: Seats[Role];
  const take = (own: Seats[Role]) => {
    const isNews = seats[role] !== own;
    mine = seats[role] = own;
    if (isNews) {
      for (const listener of [...meeting.listeners]) {
        if (listener !== changed) {
          listener();
        }
      }
    }
  };
  return {
    get guest() {
      return meeting.guest;
    },
    get host() {
      return meeting.host;
    },
    take,
    leave() {
      meeting.listeners.delete(changed);
      if (seats[role] === mine) {
        take(null as Seats[Role]);
      }
    },
  };
}
