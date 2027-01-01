import { parseInterval } from '../../interval.ts';
import { withChanges } from '../../known-options.ts';
import { newKey } from '../../new-key.ts';
import { sameJson } from '../../json.ts';
import { because } from '../../tell-page.ts';
import type { ChartState, Interval } from '../../types.ts';
import { ActiveList, isWaiting, type ActiveItem } from '../active-list.ts';
import type { InputValues } from '../define.ts';
import { readActive, type KeyedIndicator, type ListStore } from '../stored-list.ts';
import type { Moved } from '../undo-row.ts';
import { isPicked } from './definitions.ts';
import type { Settings } from './options.ts';
import type { PickedTimes } from './picking.ts';
import type { ActiveStudy, PickedId, Study, StudyChanges } from './types.ts';

/** What the setting takes. One that we cannot read stays stored, and is not shown. */
export const readStudies = (value: unknown): readonly ActiveStudy[] => readActive(value) as readonly ActiveStudy[];

/** Of one whose bars were picked. */
interface PlaceFields {
  readonly from?: number | undefined;
  readonly to?: number | undefined;
  readonly symbolId?: string | undefined;
  /** In place of the id if nobody knew it yet: the symbol that the chart was going to show. */
  readonly symbol?: string | undefined;
  readonly interval?: Interval | undefined;
}

const isTime = (time: unknown) => typeof time === 'number' && !Number.isNaN(new Date(time).getTime());

/** Why nobody can know which bars it has. Null: it is all right. */
export function flawOf({ id, ...entry }: Pick<KeyedIndicator, 'id'>): Error | null {
  if (!isPicked(id)) {
    return null;
  }
  const { from, to, symbolId, interval } = entry as PlaceFields;
  for (const [name, time] of Object.entries({ from, ...(id === 'fixed' && { to }) })) {
    if (!isTime(time)) {
      return new TypeError(`"${id}" needs "${name}", when a bar opened, got ${String(time)}`);
    }
  }
  if (id === 'fixed' && from! > to!) {
    return new RangeError('"from" is later than "to"');
  }
  if (symbolId !== undefined && typeof symbolId !== 'string') {
    return new TypeError(`"symbolId" must be a text, got ${typeof symbolId}`);
  }
  try {
    if (interval !== undefined) {
      parseInterval(interval);
    }
  } catch (cause) {
    return cause as Error;
  }
  return null;
}

/** The studies on one chart: the list of the indicators, for ours. */
export class Studies {
  readonly list: ActiveList;
  private readonly store: ListStore;
  private readonly state: () => ChartState;
  private readonly step: (what: Moved, run: () => void) => void;

  /** `step`: runs a change that the trader can take back. */
  constructor(
    store: ListStore,
    { all }: Settings,
    state: () => ChartState,
    flawed: (at: number, why: Error, isShown: boolean) => void,
    step: (what: Moved, run: () => void) => void,
  ) {
    this.store = store;
    this.step = step;
    this.state = state;
    this.list = new ActiveList(all, store, flawed);
  }

  /** Those that can be shown on this chart. One whose bars were picked belongs to its symbol. */
  get items(): readonly ActiveItem[] {
    const { info, symbol } = this.state();
    return this.list.entries.filter((item): item is ActiveItem => {
      if (isWaiting(item)) {
        return false;
      }
      if (!isPicked(item.entry.id)) {
        return true;
      }
      const { symbolId, symbol: name } = item.entry as PlaceFields;
      if (flawOf(item.entry)) {
        return false;
      }
      return symbolId !== undefined ? symbolId === info?.id : name === undefined || name === symbol;
    });
  }

  add(study: Study): ActiveStudy {
    const { id, inputs, hidden, ...place } = withChanges<Study & PlaceFields>(
      'volumeStudies',
      ['id', 'inputs', 'hidden', 'from', 'to', 'symbolId', 'interval'],
      {},
      study,
    );
    const entry = {
      ...this.list.entryOf(id!, inputs as InputValues),
      key: newKey(),
      ...(checkedHidden(hidden) && { hidden: true }),
      ...this.checkedPlace(id!, place),
    };
    return this.put(entry);
  }

  /** A new one that has no bars yet. */
  draftOf(id: PickedId): ActiveItem {
    return this.list.preview({ ...this.list.entryOf(id), key: newKey() }) as ActiveItem;
  }

  /** What a trader has picked. */
  addPicked({ entry }: ActiveItem, times: PickedTimes): ActiveItem {
    const { key } = this.put({ ...entry, ...this.here(times) });
    return this.items.find((item) => item.key === key)!;
  }

  /** `item` with other bars, which are not stored. Null: none. */
  placed(item: ActiveItem, times: PickedTimes | null): ActiveItem {
    const { from, to, ...entry } = item.entry as KeyedIndicator & PlaceFields;
    return { ...item, entry: { ...entry, ...(times && this.here(times)) } };
  }

  /** Does nothing if it has gone or has other bars since, for example in another tab. */
  move({ key, entry }: ActiveItem, times: PickedTimes): void {
    const now = this.store.now.find((each) => each.key === key);
    if (now && sameJson(placeIn(now), placeIn(entry))) {
      this.place(key, this.here(times));
    }
  }

  /** `shown`: the bars that it has on the chart, null while it shows none. */
  change(item: ActiveStudy, changes: StudyChanges, shown: PickedTimes | null): void {
    const { inputs, hidden, from, to } = withChanges<StudyChanges<'fixed'>>(
      'volumeStudies',
      ['inputs', 'hidden', 'from', 'to'],
      {},
      changes as StudyChanges<'fixed'>,
    );
    checkedHidden(hidden);
    const { key, entry } = this.wanted(item);
    const isMoved = from !== undefined || to !== undefined;
    // Only another range needs to know its ends.
    const isNeeded = isMoved && (from === undefined || (entry.id === 'fixed' && to === undefined));
    const before = this.placeNow(entry, isNeeded, shown);
    const place = isMoved ? this.checkedPlace(entry.id, { from: from ?? before.from, to: to ?? before.to }) : null;
    if (inputs !== undefined) {
      this.list.change(key, inputs as InputValues);
    }
    if (hidden !== undefined) {
      this.list.hide(key, hidden);
    }
    if (place) {
      this.place(key, place);
    }
  }

  /** On another interval than that on which it was picked its ends are other bars: the last hour ends with another one than its first minute. */
  private placeNow(entry: KeyedIndicator & PlaceFields, isNeeded: boolean, shown: PickedTimes | null): PlaceFields {
    const { interval } = this.state();
    if (!isNeeded || (entry.interval ?? interval) === interval) {
      return entry;
    }
    if (shown) {
      return shown;
    }
    throw new RangeError(
      `volumeStudies: it was picked on ${entry.interval}, so on ${interval} it needs "from" and "to"`,
    );
  }

  private place(key: string, place: PlaceFields): void {
    const item = this.list.entries.find((each) => each.key === key)!;
    const before = placeIn(item.entry);
    if (sameJson(before, { ...before, ...place })) {
      return;
    }
    const put = () =>
      this.list.put(
        this.store.now.map((each) => {
          if (each.key !== key) {
            return each;
          }
          const { symbol, ...entry } = each as KeyedIndicator & PlaceFields;
          return { ...entry, ...place };
        }),
      );
    this.step({ is: 'moved', item }, put);
  }

  /** Undefined if it has gone. In another layout one of another kind can have its key. */
  find(item: ActiveStudy): ActiveItem | undefined {
    if (typeof item?.key !== 'string') {
      throw new TypeError('volumeStudies: this is no item of "active"');
    }
    // Another module can call out of the news of another layout, before this one has heard of it.
    this.list.show();
    return this.items.find(({ key, entry }) => key === item.key && entry.id === item.id);
  }

  wanted(item: ActiveStudy): ActiveItem {
    const found = this.find(item);
    if (found) {
      return found;
    }
    throw new RangeError('This study is not on the chart any more');
  }

  private put(entry: KeyedIndicator): ActiveStudy {
    this.list.put([...this.store.now, entry]);
    return studyOf(this.items.find(({ key }) => key === entry.key) ?? (this.list.preview(entry) as ActiveItem));
  }

  private here(times: PickedTimes): PlaceFields {
    const { info, symbol, interval } = this.state();
    return { ...times, ...(info ? { symbolId: info.id } : { symbol }), interval };
  }

  private checkedPlace(id: string, place: PlaceFields): PlaceFields {
    const { from, to, symbolId, interval } = place;
    const has = (name: keyof PlaceFields) => place[name] !== undefined;
    const fields = !isPicked(id)
      ? []
      : (['from', 'symbolId', 'interval', ...(id === 'fixed' ? (['to'] as const) : [])] as const);
    const wrong = (['from', 'to', 'symbolId', 'interval'] as const).find(
      (name) => has(name) && !fields.some((each) => each === name),
    );
    if (wrong) {
      throw new TypeError(`volumeStudies: "${id}" has no "${wrong}"`);
    }
    if (!isPicked(id)) {
      return {};
    }
    const flaw = flawOf({ id, ...place } as KeyedIndicator);
    if (flaw) {
      throw because('volumeStudies', flaw);
    }
    const { symbol, ...here } = this.here({ from: from!, ...(id === 'fixed' && { to: to! }) });
    return {
      ...here,
      ...(has('symbolId') ? { symbolId } : symbol !== undefined && { symbol }),
      ...(interval !== undefined && { interval }),
    };
  }
}

const placeIn = ({ id, from, to, symbolId, symbol, interval }: KeyedIndicator & PlaceFields) => ({
  id,
  from,
  to,
  symbolId,
  symbol,
  interval,
});

function checkedHidden(hidden: unknown): boolean {
  if (hidden === undefined || typeof hidden === 'boolean') {
    return hidden === true;
  }
  throw new TypeError(`volumeStudies: "hidden" must be a boolean, got ${typeof hidden}`);
}

export const studyOf = ({ entry, inputs }: ActiveItem): ActiveStudy =>
  Object.freeze({ ...entry, inputs }) as ActiveStudy;
