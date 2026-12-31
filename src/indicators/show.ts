import type { Clock } from '../clock.ts';
import type { Layer, LegendRow, ModuleChart, Pane } from '../module-types.ts';
import { formatNumber } from '../scale/price-labels.ts';
import { because } from '../tell-page.ts';
import type { ChartState } from '../types.ts';
import { isWaiting, type ActiveItem, type ActiveList, type ListItem } from './active-list.ts';
import { IndicatorLayer, type ValueSource } from './indicator-layer.ts';
import { LaterSource } from './later-source.ts';
import type { ShownText } from './later.ts';
import { OtherBars } from './other-bars.ts';
import { ValuesNow } from './values-now.ts';
import { waitingLayer } from './waiting-layer.ts';
import { WatchedValues } from './watch-values.ts';

/** What the legend shows besides the values. */
export interface LegendLook {
  isShown(): boolean;
  /** The buttons in the row of `item`, whose label is `title` as long as it works. */
  actions(item: ActiveItem, title: string): LegendRow['actions'];
  /** Whether the trader can take one that waits off the list. */
  canRemove(): boolean;
  remove(key: string): void;
  /** Loads the list again that this id waits for. */
  reload(id: string): void;
  /** Opens the text of this one, where an editor can. */
  editorOf?(id: string): (() => void) | undefined;
  /** Why the chart shows no values with the inputs of this item, or null. Only what another input can change. */
  problemOf?(item: ActiveItem, problem: ShownText | null): void;
}

/** For what comes later than the frame. */
export interface Outside {
  readonly clock: Clock;
  random(): number;
}

interface Shown {
  readonly key: string;
  /** What it was made for: another one needs another layer. */
  readonly about: unknown;
  readonly values: ValueSource | null;
  readonly layer: IndicatorLayer | null;
  follow(item: ListItem): void;
  putOn(): void;
  takeOff(): void;
}

const aboutOf = (item: ListItem) => (isWaiting(item) ? item : item.indicator);

/** Shows the list on the chart, in its order, and follows it. `end` ends every call that is on its way. */
export function showIndicators(
  chart: ModuleChart,
  list: ActiveList,
  look: LegendLook,
  outside: Outside,
): { readonly watched: WatchedValues; end(): void } {
  let shown: Shown[] = [];
  const watched = new WatchedValues(
    (key, back) => shown.find((each) => each.key === key)?.layer?.reading(back) ?? null,
    outside.clock,
    (cause) => chart.reportError(because('A listener of "watchValues" threw', cause)),
  );
  let state: ChartState | undefined;
  chart.watch((next) => {
    const isOther = state && (next.symbol !== state.symbol || next.interval !== state.interval);
    state = next;
    if (!isOther) {
      return;
    }
    for (const { layer } of shown) {
      layer?.leave();
    }
    watched.restart();
  });

  /** `newPane`: for each time that it is put on. */
  const show = (
    item: ListItem,
    layers: readonly Layer[],
    own: Pick<Shown, 'values' | 'layer'>,
    newPane: () => Pane,
    follow: Shown['follow'],
  ): Shown => {
    let pane: Pane | undefined;
    let ends: (() => void)[] = [];
    return {
      key: item.key,
      about: aboutOf(item),
      ...own,
      follow,
      putOn() {
        pane = newPane();
        for (const layer of layers) {
          ends.push(pane.addLayer(layer));
        }
      },
      takeOff() {
        for (const end of ends) {
          end();
        }
        ends = [];
        // Does nothing on the main pane.
        pane?.remove();
      },
    };
  };

  const make = (item: ListItem): Shown => {
    if (isWaiting(item)) {
      const { key, entry } = item;
      const on = {
        canRemove: () => look.canRemove(),
        remove: () => look.remove(key),
        reload: () => look.reload(entry.id),
        editor: () => look.editorOf?.(entry.id),
      };
      return show(
        item,
        [waitingLayer(item, chart.text, on)],
        { values: null, layer: null },
        () => chart.main,
        () => {},
      );
    }
    let current = item;
    const { id, pane: place, range, decimals } = item.indicator;
    const format =
      decimals === undefined ? undefined : (value: number) => formatNumber(value, decimals, state!.language.locale);
    let pane = chart.main;
    const report = (cause: unknown) => chart.reportError(because(`Indicator "${id}" failed`, cause));
    const values =
      'run' in item.indicator
        ? new LaterSource(item.indicator, item.inputs, {
            clock: outside.clock,
            random: outside.random,
            text: chart.text,
            report,
            // The page can do nothing about one that a list has brought.
            nothing: (why) => void (item.source || report(why)),
            redraw() {
              chart.redraw();
              watched.changed();
            },
            problem: (why) => look.problemOf?.(current, why),
          })
        : new ValuesNow(item.indicator, item.inputs, report, new OtherBars(chart, () => state!.symbol));
    const layer = new IndicatorLayer(item, values, {
      format: (value) => pane.format(value),
      text: chart.text,
      state: () => state!,
      isShown: () => look.isShown(),
      actions: (title) => look.actions(current, title),
      changed: () => watched.changed(),
    });
    const newPane = () => (pane = place === 'own' ? chart.addPane({ range, format }) : chart.main);
    return show(item, layer.below ? [layer, layer.below] : [layer], { values, layer }, newPane, (next) => {
      current = next as ActiveItem;
      layer.follow(current);
    });
  };

  const showNow = () => {
    const { entries } = list;
    const keeps = ({ key, about }: Shown) => entries.some((item) => item.key === key && aboutOf(item) === about);
    const gone = shown.filter((each) => !keeps(each));
    for (const each of gone) {
      each.takeOff();
    }
    const left = shown.filter(keeps);
    const next = entries.map((item) => left.find(({ key }) => key === item.key) ?? make(item));
    // What stands behind the first one that is new or has moved is put on again, or the order would be another one.
    const first = next.findIndex((each, i) => each !== left[i]);
    const behind = first < 0 ? next.length : first;
    for (const each of left.slice(behind)) {
      each.takeOff();
    }
    shown = next;
    next.forEach((each, i) => each.follow(entries[i]!));
    for (const each of next.slice(behind)) {
      each.putOn();
    }
    chart.redraw();
    // Last: a study hears of it, which is code of the page.
    for (const { values } of gone) {
      values?.destroy?.();
    }
  };

  let isShowing = false;
  let isStale = false;
  /** A study that hears of its end may change the list again: that is shown after this one, or the older list would win. */
  const follow = () => {
    isStale = true;
    if (isShowing) {
      return;
    }
    isShowing = true;
    try {
      while (isStale) {
        isStale = false;
        showNow();
      }
    } finally {
      isShowing = false;
    }
  };
  list.watch(follow);
  follow();
  return {
    watched,
    end() {
      isStale = false;
      watched.destroy();
      for (const { values } of shown) {
        values?.destroy?.();
      }
    },
  };
}
