import type { Clock } from '../../clock.ts';
import type { LegendRow, ModuleChart } from '../../module-types.ts';
import { places } from '../../places.ts';
import { formatTime } from '../../scale/time-labels.ts';
import { because } from '../../tell-page.ts';
import type { ChartState } from '../../types.ts';
import { createUndo } from '../../undo.ts';
import type { ActiveItem, ListItem } from '../active-list.ts';
import { meetIn, type Guest } from '../guests.ts';
import type { KeyedIndicator, ListStore, StartingList } from '../stored-list.ts';
import { createTraderControls, type TraderControls } from '../trader-controls.ts';
import { showIndicatorsUndo, type Moved } from '../undo-row.ts';
import { isPicked, STUDIES } from './definitions.ts';
import { Details } from './details.ts';
import { Hands } from './hands.ts';
import { withOptions, type Settings } from './options.ts';
import type { Around } from './row.ts';
import { ShownStudies } from './shown.ts';
import { ShownValues } from './shown-values.ts';
import { flawOf, Studies, studyOf } from './studies.ts';
import type { ActiveStudy, PickedId, Study, VolumeStudiesApi } from './types.ts';

type LegendButtons = NonNullable<LegendRow['actions']>;

/** Before the ids in the menu of the indicators, where a broker can have any other one. The menu has its own keys behind a line break too. */
const PREFIX = '\nvolumeStudies:';

export function attachStudies(
  chart: ModuleChart<{ active: readonly ActiveStudy[] }>,
  first: Settings,
  start: StartingList,
  clock: Clock,
): { api: VolumeStudiesApi; cleanup(): void } {
  const { settings, reportError, text, main } = chart;
  let current = first;
  let state!: ChartState; // `watch` calls at once
  let controls: TraderControls | undefined;
  const store: ListStore = {
    get now() {
      return settings.now.active as readonly unknown[] as readonly KeyedIndicator[];
    },
    get from() {
      return settings.from.active;
    },
    get opened() {
      return settings.opened;
    },
    set: (active, home) => settings.set({ active: active as unknown as readonly ActiveStudy[] | undefined }, home),
  };
  const studies = new Studies(
    store,
    current,
    () => state,
    (at, why) => reportError(because(`A study at place ${at} does not fit`, why)),
    (what, run) => undo.step(what, run),
  );
  const { list } = studies;
  const canChange = () => !settings.fixed.includes('active');
  const hasControls = () => current.controls && canChange();
  const details = new Details(clock, { report: reportError, changed: () => chart.redraw() });
  details.use(current.source);
  const values = new ShownValues(clock, (cause) => reportError(because('A listener of "watchValues" threw', cause)));
  const dateOf: Around['dateOf'] = (time, interval = state.interval) =>
    formatTime(time, interval, state.timezone ?? 'UTC', state.language.locale, 'needed');

  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const showNow = () => {
    const { draft } = hands.picking;
    const { items } = studies;
    const isNew = draft && !items.some(({ key }) => key === draft.key);
    shown.show([...items.map((item) => (item.key === draft?.key ? draft : item)), ...(isNew ? [draft] : [])]);
    chart.redraw();
  };
  const hands = new Hands(chart as unknown as ModuleChart, studies, clock, {
    canChange,
    dateOf,
    remove: (key) => undo.remove(key),
    changed: () => {
      showNow();
      if (hands.picking.key !== picking) {
        tell();
      }
      picking = hands.picking.key;
    },
  });
  let picking: string | null = null;
  const again = (item: ActiveItem, isGone?: boolean): LegendButtons => {
    if (!isPicked(item.entry.id)) {
      return [];
    }
    return [
      {
        icon: isGone ? 'again' : 'edit',
        label: text('Pick {indicator} again', { indicator: text(item.indicator.name) }),
        run: () => hands.pick(item, (times) => studies.move(item, times)),
      },
    ];
  };
  const shown = new ShownStudies(main, {
    details,
    text,
    dateOf,
    format: main.format,
    state: () => state,
    actions: (item, title, isGone) =>
      hasControls() && controls ? [...again(item, isGone), ...(controls.actions(item, title) ?? [])] : undefined,
    goTo: (from) => void chart.show(places, { from }),
    drawn: (frame) => hands.drawn(frame),
    isSelected: (key) => hands.isSelected(key),
    gripOf: (item) => hands.gripOf(item),
    hold: (...given) => hands.hold(...given),
    picking: (key) =>
      key === hands.picking.key ? { says: hands.picking.says, cancel: () => hands.picking.end() } : null,
    saysEstimate: (key, index) => shown.estimateAt(index) === key,
    shown: (key, now) => values.set(key, now),
  });
  list.show();
  const undo = createUndo<ListItem, KeyedIndicator, Moved>(list, store);
  let opened = settings.opened;
  const flawed = new Set<string>();
  const tellFlaws = () => {
    for (const { key, entry } of list.entries) {
      const flaw = flawOf(entry);
      if (!flaw || flawed.has(key)) {
        continue;
      }
      flawed.add(key);
      reportError(because(`A study is not shown, because nobody can know its bars`, flaw));
    }
  };
  list.watch(() => {
    // Another layout can have other studies under the same keys.
    if (opened !== settings.opened) {
      hands.leave();
    }
    opened = settings.opened;
    hands.follow();
    showNow();
    tellFlaws();
    tell();
  });
  /** What the numbers on the chart are of. The last one that was known, because a chart that connects again has none for a moment. */
  let of = '';
  let undoRow: ReturnType<typeof showIndicatorsUndo> | undefined;
  chart.watch((next) => {
    const before = state as ChartState | undefined;
    state = next;
    const { info, symbol, interval } = next;
    const isOther = before && symbol !== before.symbol;
    const now = info ? JSON.stringify([info.id, info.tickSize]) : isOther ? '' : of;
    const isNew = isOther || (of !== '' && now !== of);
    if (isNew || (before && interval !== before.interval)) {
      details.clear();
      hands.leave();
      shown.leave();
    }
    if (isNew) {
      undo.forget();
      undoRow?.show();
    }
    of = now;
    if (before && before.info?.id === next.info?.id) {
      return;
    }
    showNow();
    tell();
  });

  /** From a menu, for the trader. */
  const pick = (id: string) => {
    const study = current.available.find((each) => each.id === id);
    if (!study || !canChange()) {
      return;
    }
    const { id: picked } = study;
    if (isPicked(picked)) {
      const draft = studies.draftOf(picked);
      return hands.pick(draft, (times) => {
        const added = studies.addPicked(draft, times);
        controls?.sayAdded(added);
      });
    }
    const { key } = studies.add({ id: picked as Exclude<Study['id'], PickedId> });
    const item = studies.items.find((each) => each.key === key);
    if (item) {
      controls?.sayAdded(item);
    }
  };
  const guest = (): Guest | null =>
    hasControls()
      ? {
          entries: current.available.map((study) => ({ ...study, id: PREFIX + study.id })),
          pick: (id) => pick(id.slice(PREFIX.length)),
        }
      : null;
  const makeControls = () =>
    createTraderControls(chart as unknown as ModuleChart, list, undo, {
      menu: { name: () => text('Volume profile'), icon: STUDIES[0]!.icon!, pick },
      reload() {},
      doors: () => [],
      editorOf: () => undefined,
      lockOf: () => undefined,
      sets: undefined,
    });
  const seat = meetIn('guest', chart, () => showControls());
  const showControls = () => {
    if (!hasControls()) {
      return controls?.hide();
    }
    controls ??= makeControls();
    // In the menu of the indicators if there is one, and never in both.
    controls.show(
      [{ title: null, indicators: current.available, source: null, status: 'ready' }],
      seat.host ? false : 'end',
    );
  };
  const follow = () => {
    seat.take(guest());
    showControls();
  };
  undoRow = showIndicatorsUndo(
    chart as unknown as ModuleChart,
    list,
    undo,
    { isOn: hasControls, undo: () => controls?.undo() },
    clock,
  );
  let could: boolean | undefined;
  settings.watch(() => {
    list.show();
    if (canChange() === could) {
      return;
    }
    could = canChange();
    if (!could) {
      hands.leave();
    }
    follow();
    undoRow.show();
  });
  if (settings.from.active === 'page') {
    for (const { at, why } of start.flaws) {
      reportError(because(`Entry ${at} of "initial" is left out`, why));
    }
  }
  tellFlaws();

  return {
    api: {
      get active() {
        list.show();
        return studies.items.map(studyOf);
      },
      watch(listener) {
        const heard = () => {
          try {
            listener();
          } catch (cause) {
            reportError(because('A listener of "watch" threw', cause));
          }
        };
        listeners.add(heard);
        heard();
        return () => void listeners.delete(heard);
      },
      get now() {
        const { draft, key } = hands.picking;
        return { picking: key === null ? null : (draft!.entry.id as PickedId) };
      },
      use(id) {
        if (id === null) {
          return hands.picking.end();
        }
        if (!isPicked(id)) {
          throw new RangeError(`volumeStudies: nobody picks bars for "${String(id)}"`);
        }
        pick(id);
      },
      add: <S extends Study>(study: S) => studies.add(study) as ActiveStudy & { readonly id: S['id'] },
      change(item, changes) {
        const shown = values.of(studies.wanted(item).key);
        studies.change(
          item,
          changes,
          shown && 'profiles' in shown && shown.interval === state.interval ? (shown.profiles[0] ?? null) : null,
        );
      },
      remove(item) {
        const found = studies.find(item);
        if (found) {
          undo.remove(found.key);
        }
      },
      undo: () => undo.undo(),
      update(changes) {
        current = withOptions(current.given, changes);
        details.use(current.source);
        list.setAvailable(current.all);
        follow();
        undoRow.show();
        chart.redraw();
      },
      valuesOf(item) {
        const found = studies.find(item);
        return found ? values.of(found.key) : null;
      },
      watchValues: (item, listener) => values.watch(studies.wanted(item).key, listener),
    },
    cleanup() {
      seat.leave();
      controls?.hide();
      hands.end();
      values.end();
      details.clear();
      undoRow.end();
    },
  };
}
