import { systemClock } from '../../clock.ts';
import { sameJson } from '../../json.ts';
import { newKey } from '../../new-key.ts';
import { withChanges } from '../../known-options.ts';
import { beforeOpen } from '../../controls/surface.ts';
import type { MenuItem } from '../../controls/menu.ts';
import type { Language } from '../../types.ts';
import { isWaiting } from '../active-list.ts';
import { added, chosen, removed, renamed, replaced, SetProblem, type Edit } from './book.ts';
import { setsDialog, type SetsDialog } from './dialog.ts';
import { planOf, type PlannedRow } from './plan.ts';
import { snapshotOf } from './snapshot.ts';
import { startOf } from './start.ts';
import { setSteps } from './steps.ts';
import type { SetStore } from './store.ts';
import { texts } from './texts.ts';
import { presetsOf } from './presets.ts';
import { versionOf } from './version.ts';
import type { PresetSet, SavedSet, SetEntry, SetItem, SetReview, SetsHost, SetsNow, SetsPart } from './types.ts';

/** Two panes with a line in each, and a mark. In a square of 24. */
export const SETS = 'M4 4h11v5H4zM4 13h11v7H4zM19 4v16l-2-2M19 20l2-2';

const entryOf = ({ key: _, ...entry }: NonNullable<PlannedRow['next']>): SetEntry => entry;

/** Before the id of a set of a trader. */
const OF_TRADER = 'mine:';

/** The sets of one chart. `presets`: those of the page at the start, from `presetsOf`. `sets`: those of the trader. Null: nobody can save. */
export function attachSets(host: SetsHost, presets: readonly SetItem[], sets: SetStore | null): SetsPart {
  const { chart, list, store, undo } = host;
  const { text, reportError } = chart;
  let language!: Language;
  let now: SetsNow;
  let dialog: SetsDialog | undefined; // made when somebody opens it
  let isOver = false;
  const listeners = new Set<() => void>();

  /** An id or an input that its indicator does not have is a mistake of the page. What a list brings later nobody knows yet. */
  const checkPresets = () => {
    for (const { id, active } of presets) {
      for (const { id: own, inputs = {} } of active) {
        const item = list.preview({ id: own, key: '', inputs });
        const isWrong = isWaiting(item)
          ? item.why === 'unknown' || item.why === 'inputs'
          : Object.keys(inputs).some((name) => inputs[name] !== item.inputs[name]);
        if (isWrong) {
          reportError(
            new RangeError(
              `The set "${id}" does not fit: "${own}" is not in "available", or does not take these inputs`,
            ),
          );
        }
      }
    }
  };
  /** The same objects until one of them changes, or a page that keeps one would have an old one. */
  let mine: { readonly of: readonly SavedSet[]; readonly items: readonly SetItem[] } = { of: [], items: [] };
  const itemsOf = (of: readonly SavedSet[]) => {
    if (of !== mine.of) {
      const items = of.map((set): SetItem => Object.freeze({ ...set, fixed: false }));
      mine = { of, items: items.sort((a, b) => a.name.localeCompare(b.name, language?.locale)) };
    }
    return mine.items;
  };
  const changed = () => {
    const { book, loading = false, saving = false, problem = null } = sets?.state ?? {};
    now = Object.freeze({
      available: Object.freeze([...itemsOf(book?.sets ?? []), ...presets]),
      defaultId: book?.defaultId ?? null,
      loading,
      saving,
      problem: problem && text(problem.text, problem.values),
      canSave: sets !== null && !loading && !problem,
    });
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
    dialog?.refresh();
  };

  const nameOf = ({ name, fixed }: SetItem) => (fixed ? text(name) : name);
  const ownOf = (item: SetItem): SetItem => {
    const own = now.available.find(({ id }) => id === item?.id);
    if (!own || !sameJson(own, item)) {
      throw new RangeError('This set has changed or is gone. Take it from "now" again');
    }
    return own;
  };
  const momentOf = ({ active }: SavedSet): Moment => {
    const { available } = host.options();
    return {
      list: store.now,
      opened: store.opened,
      from: store.from,
      versions: active.map(({ id }) => versionOf(available, id)?.versionId ?? null),
    };
  };
  /** Nothing is on the chart before the whole plan stands, and `validate` of the page may have opened another layout meanwhile. */
  const planned = (item: SetItem) => {
    if (isOver || !host.canChange()) {
      throw new Error('The indicators of this chart cannot be changed');
    }
    const set = ownOf(item);
    list.show();
    const before = momentOf(set);
    const rows = planOf(set, host, language.locale);
    if (isOver || !isSame(before, momentOf(set))) {
      throw new Error('The chart was changed while the set was checked');
    }
    return {
      set,
      before,
      rows,
      active: rows.flatMap(({ next }) => (next ? [entryOf(next)] : [])),
      reasons: rows.flatMap(({ title, changes }) =>
        changes.map((change) => text('{name}: {reason}', { name: title, reason: change })),
      ),
    };
  };
  /** `isStart`: nobody has asked for it, so who takes it back has chosen the list of before, and it must not come again. */
  const put = ({ set, rows }: ReturnType<typeof planned>, isStart = false) =>
    undo.put(
      rows.flatMap(({ next }) => next ?? []),
      { is: 'set', name: nameOf(set) },
      isStart,
    );

  const useAs = (item: SetItem, isStart: boolean): SetReview | null => {
    const plan = planned(item);
    const { reasons, active, before } = plan;
    if (!reasons.length) {
      put(plan, isStart);
      return null;
    }
    const apply = () => {
      const again = planned(plan.set);
      if (!isSame(before, again.before) || !sameJson([again.reasons, again.active], [reasons, active])) {
        throw new RangeError('Something has changed since. Use the set again');
      }
      put(again);
    };
    return { reasons, active, apply: active.length ? apply : null };
  };
  const use = (item: SetItem) => useAs(item, false);

  /** What a trader reads if nothing was stored. */
  const said = (cause: unknown) =>
    cause instanceof SetProblem
      ? Object.assign(new Error(text(cause.shown.text, cause.shown.values)), { cause })
      : cause;
  const change = async (edit: () => Edit) => {
    try {
      if (!sets) {
        throw new Error('The sets have no "user" and no "storage", so nothing can be saved');
      }
      if (isOver) {
        throw new Error('This chart is gone, so nothing can be saved from it');
      }
      await sets.change(edit());
    } catch (cause) {
      throw said(cause);
    }
  };
  /** What the storage has of a set of the trader. */
  const savedOf = (item: SetItem): SavedSet => {
    const { fixed, ...set } = ownOf(item);
    if (fixed) {
      throw new Error('A set of the page cannot be changed');
    }
    return set;
  };
  const capture = () => {
    list.show();
    const active = snapshotOf(host);
    if (!active.length) {
      throw new SetProblem({ text: texts.nothing });
    }
    return active;
  };
  const itemOf = (id: string) => {
    // Not in `now`, which stands still once the chart is gone.
    const item = itemsOf(sets!.state.book.sets).find((each) => each.id === id);
    if (!item) {
      throw new Error(text(texts.gone));
    }
    return item;
  };
  const save = async (name: string) => {
    const id = OF_TRADER + newKey();
    await change(() => added(id, name, capture()));
    return itemOf(id);
  };
  const rename = async (item: SetItem, name: string) => {
    await change(() => renamed(savedOf(item), name));
    return itemOf(item.id);
  };
  const replace = async (item: SetItem) => {
    await change(() => replaced(savedOf(item), capture()));
    return itemOf(item.id);
  };
  const remove = (item: SetItem) => change(() => removed(savedOf(item)));
  const setDefault = (item: SetItem | null) =>
    change(() => {
      const own = item && ownOf(item);
      return chosen(own?.id ?? null, own !== null && !own.fixed);
    });
  const reload = async () => {
    await sets?.load();
    if (now.problem) {
      throw new Error(now.problem);
    }
  };

  const steps = setSteps({
    text,
    nameOf,
    use,
    save,
    rename,
    replace,
    remove,
    setDefault,
    rowsNow: () => planOf({ id: '', name: '', active: snapshotOf(host) }, host, language.locale),
    reload: () => void sets?.load(),
    now: () => now,
    rowsOf: (item) => planOf(item, host, language.locale),
    refresh: (focus) => dialog!.refresh(focus),
    valueOf: (field) => dialog!.valueOf(field),
    say: (news) => dialog!.say(news),
    missed: (reason) =>
      dialog!.isOpen || tellOnChart(text('{name}: {reason}', { name: text('Indicator sets'), reason })),
    reportError,
    close: () => dialog!.close(),
  });
  const open = (giveBack: () => void) => {
    if (isOver || !host.canChange()) {
      return;
    }
    dialog ??= setsDialog(chart, steps.scene, () => steps.reset());
    endNotice();
    // Another tab may have no way to tell of its sets.
    void sets?.load();
    dialog.open(giveBack);
  };
  const item = (): MenuItem => ({ key: '\r', label: text('Indicator sets'), icon: SETS, leads: true });

  // At once with the first state, so that a page finds its sets.
  chart.watch((state) => {
    if (state.language === language) {
      return;
    }
    ({ language } = state);
    changed();
  });
  checkPresets();
  let toldAt: Pick<SetsHost['store'], 'now' | 'opened'> | undefined; // when a line was shown
  const tellOnChart = (line: string) => {
    if (isOver) {
      return;
    }
    chart.notice(line);
    toldAt = { now: store.now, opened: store.opened };
  };
  let asIs: string | undefined; // why the set for new charts did not come
  const notHere = (item: SetItem | undefined, reason: string) =>
    item
      ? text('{name} is not on this chart: {reason}', { name: nameOf(item), reason })
      : text('The set for new charts is gone');
  /** Undefined: nobody knows yet whether there is one. */
  const forNewCharts = () => {
    const { defaultId, loading, problem } = now;
    return loading || problem
      ? undefined
      : { isChosen: defaultId !== null, item: now.available.find(({ id }) => id === defaultId) };
  };
  const start =
    sets &&
    startOf(host, systemClock, {
      begin() {
        const { isChosen, item } = forNewCharts() ?? {};
        if (!isChosen) {
          return isChosen === false;
        }
        try {
          const review = item && useAs(item, true);
          asIs = notHere(item, review?.reasons[0] ?? '');
          return review === null;
        } catch (cause) {
          reportError(cause);
          return true;
        }
      },
      late(isNew) {
        const { isChosen, item } = forNewCharts() ?? {};
        if (isChosen) {
          tellOnChart(
            asIs ?? notHere(item, isNew ? text('it came too late') : text('your layouts have not loaded yet')),
          );
        }
        return isChosen !== undefined;
      },
    });
  const unwatch = sets?.watch(() => {
    changed();
    start?.look();
  });
  // Whoever goes on with the chart has read it.
  const endNotice = () => {
    if (toldAt) {
      chart.notice(null);
    }
    toldAt = undefined;
  };
  list.watch(() => {
    dialog?.refresh();
    if (store.now !== toldAt?.now || store.opened !== toldAt.opened) {
      endNotice();
    }
    // After a module that has just opened its own, and before it has said whether the chart is new.
    queueMicrotask(() => start?.look());
  });
  chart.addMenu({
    items: () =>
      host.hasMenu()
        ? {
            about: 'view',
            items: [{ key: 'sets', label: text('Indicator sets'), icon: SETS, run: () => open(() => chart.focus()) }],
          }
        : null,
  });

  return {
    api: {
      get now() {
        return now;
      },
      watch(listener) {
        // One of its own for each call, also of the same function.
        const own = () => {
          try {
            listener();
          } catch (cause) {
            reportError(cause);
          }
        };
        listeners.add(own);
        own();
        return () => void listeners.delete(own);
      },
      use,
      save,
      rename,
      replace,
      remove,
      setDefault,
      reload,
      update(changes) {
        const next = withChanges<{ available: readonly PresetSet[] | undefined }>('sets', ['available'], {}, changes);
        if (!('available' in changes)) {
          return;
        }
        presets = presetsOf(next.available ?? []);
        changed();
        checkPresets();
      },
      get isOpen() {
        return !!dialog?.isOpen;
      },
      open: (at) => open(beforeOpen(chart, at)),
      close: () => dialog?.close(),
    },
    item,
    open: (at) => open(() => at.focus()),
    show() {
      start?.look();
      if (host.canChange()) {
        dialog?.refresh();
      } else {
        dialog?.close();
      }
    },
    end() {
      isOver = true;
      listeners.clear();
      unwatch?.();
      start?.end();
      dialog?.leave();
    },
  };
}

interface Moment {
  readonly list: SetsHost['store']['now'];
  readonly opened: number;
  readonly from: string;
  /** Of those in the set that come from a list. */
  readonly versions: readonly (string | null)[];
}

const isSame = (a: Moment, b: Moment) =>
  a.list === b.list && a.opened === b.opened && a.from === b.from && sameJson(a.versions, b.versions);
