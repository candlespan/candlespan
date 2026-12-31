import { withChanges } from '../known-options.ts';
import { isObject } from '../tell-page.ts';
import type { Surface } from '../controls/surface.ts';
import type { Undo } from '../undo.ts';
import { isWaiting, type ActiveList, type ListItem } from './active-list.ts';
import type { IndicatorDefinition, InputValues, InputValuesOf } from './define.ts';
import type { Available, IndicatorsLiveOptions } from './options.ts';
import type { UsedSet } from './sets/types.ts';
import type { TraderControls } from './trader-controls.ts';
import type { IndicatorValues, WatchedValues } from './watch-values.ts';

/** Without the first case, an indicator that has none would take any value, because `{}` does. */
export type InputsOf<I extends IndicatorDefinition> = I extends IndicatorDefinition
  ? keyof I['inputs'] extends never
    ? Readonly<Record<string, never>>
    : InputValuesOf<I['inputs']>
  : never;

/** An indicator on a chart. Stored as JSON it fits into `initial`. */
export type ShownIndicator<I extends IndicatorDefinition = IndicatorDefinition> = I extends IndicatorDefinition
  ? {
      /** Stays the same when the inputs change, also in what is stored. */
      readonly key: string;
      readonly id: I['id'];
      readonly inputs: InputsOf<I>;
      /** Not drawn, but still in the list and in the legend. */
      readonly hidden?: boolean | undefined;
    }
  : never;

/** The one of `I` with this id. Written like this, because the id of a plain `IndicatorDefinition` is any string. */
type WithId<I extends IndicatorDefinition, Id> = I extends { readonly id: infer Own }
  ? Id extends Own
    ? I
    : never
  : never;

/**
 * `open()` shows the list of what can be added. What does not fit throws, and changes nothing. With `out`, because the compiler does not see on its own that a chart
 * with more indicators does not fit where fewer are expected.
 */
export interface IndicatorsApi<
  out I extends IndicatorDefinition = IndicatorDefinition,
  A extends Available = Available,
> extends Surface {
  /** The form with the inputs of one of `active`. Does nothing for one that has none, or that is not shown. */
  readonly settings: Omit<Surface, 'open'> & { open(item: ShownIndicator<I>, at?: HTMLElement): void };
  /**
   * The list of now, with those that cannot be shown, each with its inputs as they were saved. The items stay as they were
   * read: read them again after a change.
   */
  readonly active: readonly ShownIndicator<I>[];
  /** Inputs that are missing take their default. While the list of a source is on its way, one with its prefix waits for it. */
  add<Id extends I['id']>(indicator: {
    readonly id: Id;
    readonly inputs?: Partial<InputsOf<WithId<I, Id>>> | undefined;
  }): ShownIndicator<WithId<I, Id>>;
  /** What is missing or `undefined` stays as it is, also in `inputs`. One that waits has none that can change. Throws for one that has gone. */
  change<Item extends ShownIndicator<I>>(
    item: Item,
    changes: { readonly inputs?: Partial<Item['inputs']> | undefined; readonly hidden?: boolean | undefined },
  ): void;
  /** Does nothing for one that is not on the chart any more. */
  remove(item: ShownIndicator<I>): void;
  /**
   * What it says about the last bar that it has values for. Null while it has none, and for one that is not shown. In a hidden chart
   * nothing is calculated, so there it stands still.
   */
  valuesOf(item: ShownIndicator<I>): IndicatorValues | null;
  /**
   * Tells `listener` the values of now, and then after every change of a price or an input. When a bar ends it hears of that bar with
   * `closed: true` first, and of the next one after it. It stays with the item, also while that cannot be shown. Returns its end.
   */
  watchValues(item: ShownIndicator<I>, listener: (values: IndicatorValues) => void): () => void;
  /** What is missing stays as it is, `undefined` puts an option back to its default. `available` has none. */
  update(options: Partial<IndicatorsLiveOptions<A>>): void;
  /** "Default" in the menu: the list is that of the page again. */
  reset(): void;
  /** What `undo` would take back, until the next change of the list, whoever makes it. */
  readonly canUndo: 'removed' | 'reset' | 'set' | null;
  undo(): void;
}

/** What we do not know in it stays. All of it is frozen. */
const shown = (item: ListItem): ShownIndicator => {
  const { entry } = item;
  return { ...entry, inputs: isWaiting(item) ? (isObject(entry.inputs) ? entry.inputs : {}) : item.inputs };
};

/** What `onChange` gets for an item: a copy that the page can do anything with. */
export const savedOf = (item: ListItem): ShownIndicator =>
  // One of a list that arrives later as it is stored: with only what was set.
  structuredClone({
    ...item.entry,
    inputs: isWaiting(item) || item.source ? (item.entry.inputs ?? {}) : item.inputs,
  }) as ShownIndicator;

/** Its key, or null if it is gone. In another layout an indicator of another kind can have it. */
function keyOf(item: ShownIndicator, { entries }: ActiveList): string | null {
  if (typeof item?.key !== 'string') {
    throw new TypeError('indicators: this is no item of "active"');
  }
  return entries.some(({ key, entry }) => key === item.key && entry.id === item.id) ? item.key : null;
}

export function createApi(
  list: ActiveList,
  undo: Undo<ListItem, UsedSet>,
  watched: WatchedValues,
  controls: { get(): TraderControls | undefined; openable(): TraderControls | undefined },
  update: IndicatorsApi['update'],
): IndicatorsApi {
  /** The list of now: another module can call out of the news of another layout, before this one has heard of it. */
  const current = () => {
    list.show();
    return list;
  };
  return {
    get isOpen() {
      return !!controls.get()?.menu.isOpen;
    },
    open: (at) => controls.openable()?.menu.open(at),
    close: () => controls.get()?.menu.close(),
    settings: Object.freeze({
      get isOpen() {
        return !!controls.get()?.settings.isOpen;
      },
      open(item: ShownIndicator, at?: HTMLElement) {
        const key = keyOf(item, current());
        if (key !== null) {
          controls.openable()?.settings.open(key, at);
        }
      },
      close: () => controls.get()?.settings.close(),
    }),
    get active() {
      return current().entries.map(shown);
    },
    // It has this id, but the compiler cannot follow that.
    add(indicator) {
      const { id, inputs } = withChanges<{ id: string; inputs?: object | undefined }>(
        'indicators',
        ['id', 'inputs'],
        {},
        indicator,
      );
      return shown(list.add(id!, inputs as InputValues)) as never;
    },
    change(item, changes) {
      const { inputs, hidden } = withChanges<typeof changes>('indicators', ['inputs', 'hidden'], {}, changes);
      if (hidden !== undefined && typeof hidden !== 'boolean') {
        throw new TypeError(`indicators: "hidden" must be a boolean, got ${typeof hidden}`);
      }
      const key = keyOf(item, current());
      if (key === null) {
        throw new RangeError('This indicator is not on the chart any more');
      }
      if (inputs !== undefined) {
        list.change(key, inputs as InputValues);
      }
      if (hidden !== undefined) {
        list.hide(key, hidden);
      }
    },
    remove(item) {
      const key = keyOf(item, current());
      if (key !== null) {
        undo.remove(key);
      }
    },
    valuesOf(item) {
      const key = keyOf(item, current());
      return key === null ? null : watched.read(key, 0);
    },
    watchValues(item, listener) {
      if (typeof listener !== 'function') {
        throw new TypeError(`indicators: "watchValues" needs a function, got ${typeof listener}`);
      }
      const key = keyOf(item, current());
      if (key === null) {
        throw new RangeError('This indicator is not on the chart any more');
      }
      return watched.watch(key, listener);
    },
    update,
    reset: () => undo.reset(),
    get canUndo() {
      current();
      return undo.last?.is ?? null;
    },
    undo: () => undo.undo(),
  };
}
