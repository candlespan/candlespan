import { because } from '../tell-page.ts';
import type { Indicator } from './define.ts';
import type { MenuEntry } from './guests.ts';
import type { LaterIndicator, ShownText } from './later.ts';
import {
  checkPrefixes,
  isSource,
  UNREADABLE,
  usableState,
  type IndicatorSource,
  type SourceState,
  type UsableState,
} from './source.ts';

/** What the lists that arrive later say about an id. */
export type Found =
  | { readonly is: 'there'; readonly definition: LaterIndicator; readonly source: IndicatorSource }
  | { readonly is: 'unfinished'; readonly name: string; readonly note: ShownText }
  | { readonly is: 'loading'; readonly source: IndicatorSource }
  | { readonly is: 'not loaded'; readonly reason: ShownText | null; readonly source: IndicatorSource }
  | { readonly is: 'missing'; readonly says: ShownText; readonly source: IndicatorSource }
  | { readonly is: 'unknown' }; // no source has its prefix

export interface Group {
  readonly title: ShownText | null; // null: no heading
  readonly indicators: readonly MenuEntry[];
  readonly source: IndicatorSource | null;
  readonly status: 'ready' | 'loading' | 'not loaded';
}

interface Watched {
  readonly source: IndicatorSource;
  readonly prefix: string;
  stop: (() => void) | null; // null: it could not be watched
  state: unknown; // the last one, null if reading it threw, at first UNREAD, which no source can have
  list: UsableState; // made of that
  reads: number;
  readonly reported: Set<string>;
}

/** Until `set` comes to it: another source can change before that. */
const UNREAD: UsableState = { ...UNREADABLE, status: 'loading' };

/** The lists that arrive later, for one chart. A source and `report` may call back at once, so all is written down before they are told. */
export class Catalog {
  private single: readonly (Indicator | LaterIndicator)[] = [];
  private lists: readonly Watched[] = [];

  constructor(
    private readonly changed: () => void,
    private readonly report: (cause: unknown) => void,
  ) {}

  /** Throws for two sources with one prefix and for a single indicator whose id begins with one, and changes nothing then. */
  set(available: readonly (Indicator | LaterIndicator | IndicatorSource)[]): void {
    checkPrefixes(available);
    const single = available.filter((each): each is Indicator | LaterIndicator => !isSource(each));
    const before = this.lists;
    const lists = available.filter(isSource).map(
      (source): Watched =>
        before.find((each) => each.source === source) ?? {
          source,
          prefix: source.prefix,
          stop: null,
          state: UNREAD,
          list: UNREAD,
          reads: 0,
          reported: new Set(),
        },
    );
    this.single = single;
    this.lists = lists;
    for (const each of before) {
      if (!lists.includes(each)) {
        this.guard(each, 'left', () => each.stop?.());
      }
    }
    for (const each of lists) {
      if (!before.includes(each) && this.lists.includes(each)) {
        this.watch(each);
      }
    }
  }

  find(id: string): Found {
    const watched = this.listOf(id);
    if (!watched) {
      return { is: 'unknown' };
    }
    const { list, source } = watched;
    const definition = list.definitions.get(id);
    if (definition) {
      return { is: 'there', definition, source };
    }
    const unfinished = list.unfinished.get(id);
    if (unfinished) {
      return { is: 'unfinished', name: unfinished.name, note: unfinished.note };
    }
    const { status, problem, missing } = list;
    if (list.refused.has(id) || status === 'failed' || (status === 'ready' && problem)) {
      return { is: 'not loaded', reason: problem ?? null, source };
    }
    return status === 'loading' ? { is: 'loading', source } : { is: 'missing', says: missing, source };
  }

  /** Of the menu, the single ones first. */
  get groups(): readonly Group[] {
    const later = this.lists.flatMap(({ source, list: { groups, status } }): Group[] => {
      if (groups.length) {
        return groups.map((group) => ({ ...group, source, status: 'ready' }));
      }
      return status === 'ready'
        ? []
        : [{ title: null, indicators: [], source, status: status === 'failed' ? 'not loaded' : status }];
    });
    return this.single.length
      ? [{ title: null, indicators: this.single, source: null, status: 'ready' }, ...later]
      : later;
  }

  /** What the list of this source has and cannot be used. */
  unfinishedOf(
    source: IndicatorSource,
  ): readonly { readonly id: string; readonly name: string; readonly note: ShownText }[] {
    return [...(this.lists.find((each) => each.source === source)?.list.unfinished.values() ?? [])];
  }

  /** Loads the list again that this id belongs to. */
  reload(id: string): void {
    const watched = this.listOf(id);
    if (watched) {
      this.guard(watched, 'loaded again', () => watched.source.reload());
    }
  }

  destroy(): void {
    this.set([]);
  }

  private listOf(id: string): Watched | undefined {
    return this.lists.find(({ prefix }) => id.startsWith(prefix));
  }

  /** A source that cannot be watched counts as failed, whatever it has: nobody would hear that it takes an indicator back. */
  private watch(watched: Watched): void {
    this.guard(watched, 'watched', () => {
      // It may call before `watch` has returned, and after it has left.
      const heard = () => watched.stop && this.lists.includes(watched) && this.read(watched) && this.changed();
      const stop = watched.source.watch(heard);
      if (typeof stop !== 'function') {
        throw new TypeError('"watch" has to return a function');
      }
      watched.stop = stop;
    });
    if (!watched.stop) {
      watched.list = UNREADABLE;
    } else if (this.lists.includes(watched)) {
      this.read(watched);
    } else {
      this.guard(watched, 'left', watched.stop);
    }
  }

  /** Whether it has another state now that `changed` has to hear of. */
  private read(watched: Watched): boolean {
    const faults: Error[] = [];
    const turn = ++watched.reads;
    let state: unknown = null;
    let list = UNREADABLE;
    try {
      state = watched.source.state;
      const leaveOut = (cause: unknown) =>
        faults.push(because(`An indicator of the list "${watched.prefix}" is left out`, cause));
      list = usableState(state as SourceState, watched.prefix, leaveOut);
    } catch (cause) {
      faults.push(because(`The list "${watched.prefix}" cannot be read`, cause));
    }
    // While it was asked it told of a newer state, and that one is read.
    if (turn !== watched.reads) {
      return false;
    }
    const isNew = state !== watched.state;
    if (isNew) {
      Object.assign(watched, { state, list });
    }
    for (const fault of faults) {
      this.tell(watched, fault);
    }
    return isNew && state === watched.state && this.lists.includes(watched);
  }

  private guard(watched: Watched, what: string, run: () => void): void {
    try {
      run();
    } catch (cause) {
      this.tell(watched, because(`The list "${watched.prefix}" cannot be ${what}`, cause));
    }
  }

  /** Once, and not again with every state. */
  private tell({ reported }: Watched, error: Error): void {
    if (reported.has(error.message)) {
      return;
    }
    reported.add(error.message);
    this.report(error);
  }
}
