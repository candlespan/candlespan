import type { MenuOpener } from '../../controls/menu-button.ts';
import type { MenuItem } from '../../controls/menu.ts';
import type { Surface } from '../../controls/surface.ts';
import type { ModuleChart } from '../../module-types.ts';
import type { UndoOfLists } from '../../undo.ts';
import type { ActiveList, ListItem } from '../active-list.ts';
import type { Catalog } from '../catalog.ts';
import type { IndicatorDefinition } from '../define.ts';
import type { Available, Denied, StartIndicator } from '../options.ts';
import type { KeyedIndicator, ListStore } from '../stored-list.ts';
import type { SavedSet, SetEntry } from './stored.ts';

export type * from './stored.ts';

/** A set that your page offers. What is missing in `inputs` follows the defaults of today. */
export interface PresetSet<I extends IndicatorDefinition = IndicatorDefinition> {
  /** Never changes: the choice "For new charts" is stored by it. */
  readonly id: string;
  /** In English, translated like every text of the chart. */
  readonly name: string;
  /** At least one, or `indicatorSets` throws. */
  readonly active: readonly (StartIndicator<I> & { readonly key?: undefined; readonly hidden?: boolean | undefined })[];
}

/** One of the list. Another object once something of it changes. */
export interface SetItem extends SavedSet {
  /** From your page: nobody can rename, replace or remove it. */
  readonly fixed: boolean;
}

export interface SetsNow {
  /** Those of the trader by name, then yours in your order. */
  readonly available: readonly SetItem[];
  /** The `id` of the one that a new chart of the trader begins with. Null: with your `initial`. */
  readonly defaultId: string | null;
  /** Those of the trader are on their way for the first time. */
  readonly loading: boolean;
  readonly saving: boolean;
  /** Why those of the trader are not here, or are old, in the language of the chart. */
  readonly problem: string | null;
  /** Whether the trader can save: there is a storage, and what it has can be read. */
  readonly canSave: boolean;
}

/** Why a set cannot come onto the chart as it is. The chart is as before. */
export interface SetReview {
  /** In the language of the chart: 'RSI: Length 7 → 14', 'Flow: Not for your account'. */
  readonly reasons: readonly string[];
  /** What `apply` would put on the chart. */
  readonly active: readonly SetEntry[];
  /** Null: nothing of the set can be used. Throws when the set, the chart or what is available has changed since. */
  readonly apply: (() => void) | null;
}

/** `open()` shows the list of the sets. */
export interface SetsApi<I extends IndicatorDefinition = IndicatorDefinition> extends Surface {
  /** The same object until something changes. */
  readonly now: SetsNow;
  /** Calls it now, and after every change of `now`. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** Puts it in the place of all indicators of this chart, and `undo()` of the indicators takes it back. Null: done. */
  use(item: SetItem): SetReview | null;
  /**
   * Saves the indicators of this chart as a new set of the trader. This and the next four reject when nothing was stored, with a
   * message for the trader in the language of the chart. No chart changes with them.
   */
  save(name: string): Promise<SetItem>;
  rename(item: SetItem, name: string): Promise<SetItem>;
  /** The same name, with the indicators of this chart. */
  replace(item: SetItem): Promise<SetItem>;
  remove(item: SetItem): Promise<void>;
  /**
   * A new chart begins with this one, if it can be used as it is. One of your page can be it too. Null: with your `initial`. No chart
   * that is there changes. Rejects as `save`.
   */
  setDefault(item: SetItem | null): Promise<void>;
  /** Asks your storage for what is new. Rejects as `save`. */
  reload(): Promise<void>;
  /** `available`: other sets of your page, for this chart. `undefined`: none. What stands on a chart or was saved stays. */
  update(changes: { readonly available?: readonly PresetSet<I>[] | undefined }): void;
}

/** What a step of `undo` takes back. */
export interface UsedSet {
  readonly is: 'set';
  /** As the trader reads it. */
  readonly name: string;
}

/** What the indicators of one chart let the sets do. */
export interface SetsHost {
  readonly chart: ModuleChart;
  readonly list: ActiveList;
  readonly store: ListStore;
  readonly catalog: Pick<Catalog, 'find' | 'reload'>;
  readonly undo: UndoOfLists<ListItem, UsedSet, KeyedIndicator>;
  options(): { readonly available: readonly Available[]; readonly denied: Denied };
  /** Whether a trader can change the list. */
  canChange(): boolean;
  /** Whether we have buttons for that. */
  hasMenu(): boolean;
}

/** What the sets give the indicators of one chart. */
export interface SetsPart {
  readonly api: SetsApi;
  /** The first item of the menu of the indicators, and what it opens. */
  readonly item: () => MenuItem;
  open(at: MenuOpener): void;
  /** Something of what is on the chart or available is another one. */
  show(): void;
  end(): void;
}

/** What `indicatorSets(…)` gives. `Presets` is only there for the compiler, which checks them against `available`. */
export interface IndicatorSets<out Presets extends readonly PresetSet[] = readonly PresetSet[]> {
  readonly presets: Presets;
  attach(host: SetsHost): SetsPart;
}
