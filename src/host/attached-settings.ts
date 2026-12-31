import { StateStore } from '../chart/state-store.ts';
import type { Field } from '../controls/inputs.ts';
import { plain, sameJson } from '../json.ts';
import { reasonOf } from '../reason-of.ts';
import { changesOf, checkField } from '../settings-check.ts';
import type { Home } from '../settings-types.ts';
import type { KeptSettings, Values } from './kept-settings.ts';
import { withLeftOut } from './left-out.ts';
import { isHome, type Judged, type Part } from './settings-table.ts';

/** The first one that has a value counts. */
const HOMES = ['layout', 'person'] as const;

/** What counts for one module in one chart. */
export class AttachedSettings {
  readonly store: StateStore<{
    readonly now: Values;
    readonly from: Readonly<Record<string, 'page' | Home>>;
    readonly fixed: readonly string[];
    readonly opened: number;
  }>;
  /** What a form can show. */
  readonly fields: Readonly<Record<string, Field>>;
  private readonly page: Map<string, Judged>;
  /** What is stored, by home and key. `read` is not asked again for the same content. */
  private readonly judged = { layout: new Map<string, Judged>(), person: new Map<string, Judged>() };
  private isClosed = false;

  constructor(
    private readonly name: string,
    private readonly parts: Readonly<Record<string, Part>>,
    private readonly kept: Pick<KeptSettings, 'saved' | 'of' | 'put' | 'told' | 'isFixed' | 'unknownFixed' | 'opened'>,
    private readonly report: (error: Error) => void,
  ) {
    this.page = new Map(Object.entries(parts).map(([key, part]) => [key, part.default]));
    this.fields = Object.freeze(
      Object.fromEntries(Object.entries(parts).flatMap(([key, { field }]) => (field ? [[key, field]] : []))),
    );
    this.store = new StateStore(this.counting());
  }

  /** After a change of what is stored or fixed. */
  refresh(): void {
    this.refreshed()();
  }

  /** The same, but the watchers and `report` hear of it only with a call of what this returns. */
  refreshed(): () => void {
    const flaws = this.kept
      .unknownFixed(this.name, this.parts)
      .map((name) => `"fixed" has "${name}", and there is no such setting`);
    for (const home of HOMES) {
      const stored = this.kept.of(home, this.name);
      for (const [key, part] of Object.entries(this.parts)) {
        const before = this.judged[home].get(key);
        if (!Object.hasOwn(stored, key)) {
          this.judged[home].delete(key);
        } else if (!before || !sameJson(before.content, stored[key])) {
          const judged = part.judge(stored[key]);
          this.judged[home].set(key, judged);
          if (judged.flaw !== undefined) {
            flaws.push(`The stored "${key}" is not used: ${judged.flaw}`);
          }
        }
      }
    }
    const tell = this.store.hold(this.counting());
    return () => {
      tell();
      for (const flaw of flaws) {
        this.report(new Error(flaw));
      }
    };
  }

  set(changes: object, home?: Home): void {
    if (this.isClosed) {
      return;
    }
    if (home !== undefined && !isHome(home)) {
      throw new TypeError(`${this.name}: the home has to be "layout" or "person", got "${reasonOf(home)}"`);
    }
    const { now, from } = this.store.current;
    const { saved } = this.kept;
    // Everything that can throw comes before the first change.
    const wanted = changesOf(this.name, this.parts, changes);
    for (const [key] of wanted) {
      if (this.kept.isFixed(this.name, key)) {
        throw new Error(`${this.name}: "${key}" is fixed by the page`);
      }
    }
    const taken = wanted.flatMap(([key, value]) => {
      const counting = from[key]!;
      if (value === undefined && !home && counting === 'page') {
        return [];
      }
      const to = home ?? (counting === 'page' ? this.parts[key]!.home : counting);
      return [
        { key, to, judged: value === undefined ? undefined : this.checked(key, value, this.judged[to].get(key), true) },
      ];
    });
    for (const each of HOMES) {
      const own = taken.filter(({ to }) => to === each);
      for (const { key, judged } of own) {
        if (judged) {
          this.judged[each].set(key, judged);
        }
      }
      this.kept.put(each, this.name, Object.fromEntries(own.map(({ key, judged }) => [key, judged?.content])), now);
    }
    this.refresh();
    if (this.kept.saved !== saved) {
      this.kept.told();
    }
  }

  setDefaults(changes: object): void {
    if (this.isClosed) {
      return;
    }
    const taken = changesOf(this.name, this.parts, changes).map(
      ([key, value]) =>
        [
          key,
          value === undefined ? this.parts[key]!.default : this.checked(key, value, this.page.get(key), false),
        ] as const,
    );
    for (const [key, judged] of taken) {
      this.page.set(key, judged);
    }
    this.store.set(this.counting());
  }

  close(): void {
    this.isClosed = true;
  }

  /** Throws for what does not fit. `before` itself if the content is the same. */
  private checked(key: string, value: unknown, before: Judged | undefined, isStored: boolean): Judged {
    const { field, judge } = this.parts[key]!;
    if (field) {
      checkField(this.name, key, field, value);
      return { content: value, value };
    }
    const fits = before && before.flaw === undefined;
    try {
      const next = plain(value);
      const content = isStored && fits ? withLeftOut(before.content, before.value, next) : next;
      if (fits && sameJson(before.content, content)) {
        return before;
      }
      const judged = judge(content);
      if (judged.flaw === undefined) {
        return judged;
      }
      throw new Error(judged.flaw);
    } catch (cause) {
      throw new Error(`${this.name}: "${key}" cannot be used: ${reasonOf(cause)}`, { cause });
    }
  }

  private counting() {
    const now: Record<string, unknown> = {};
    const from: Record<string, 'page' | Home> = {};
    for (const [key, page] of this.page) {
      const counts = (home: Home) => this.judged[home].has(key) && this.judged[home].get(key)!.flaw === undefined;
      const home = this.kept.isFixed(this.name, key) ? undefined : HOMES.find(counts);
      from[key] = home ?? 'page';
      now[key] = (home ? this.judged[home].get(key)! : page).value;
    }
    const fixed = [...this.page.keys()].filter((key) => this.kept.isFixed(this.name, key));
    return {
      now: Object.freeze(now),
      from: Object.freeze(from),
      fixed: Object.freeze(fixed),
      opened: this.kept.opened,
    };
  }
}
