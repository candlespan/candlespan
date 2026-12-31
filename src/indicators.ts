import { systemClock } from './clock.ts';
import { ActiveList, type ActiveItem, type ListItem } from './indicators/active-list.ts';
import type { InputValues } from './indicators/define.ts';
import { meetIn } from './indicators/guests.ts';
import { createApi, savedOf, type IndicatorsApi, type ShownIndicator } from './indicators/api.ts';
import { Catalog, type Group } from './indicators/catalog.ts';
import {
  singlesOf,
  withOptions,
  type ActiveIndicator,
  type Available,
  type IndicatorsOptions,
  type Offered,
} from './indicators/options.ts';
import type { Lock } from './indicators/menu.ts';
import { showIndicators } from './indicators/show.ts';
import { readActive, startingList, type KeyedIndicator, type ListStore } from './indicators/stored-list.ts';
import { createTraderControls, type TraderControls } from './indicators/trader-controls.ts';
import type { ShownText } from './indicators/later.ts';
import type { IndicatorSets, PresetSet, SetsApi, UsedSet } from './indicators/sets/types.ts';
import { isSource, type IndicatorSource, type PartsInChart } from './indicators/source.ts';
import { showIndicatorsUndo } from './indicators/undo-row.ts';
import type { ChartModule } from './module-types.ts';
import { because, isObject, tellInOrder } from './tell-page.ts';
import { createUndo } from './undo.ts';

export type { IndicatorsApi, ShownIndicator } from './indicators/api.ts';
export type { IndicatorValues } from './indicators/watch-values.ts';
export { builtIn } from './indicators/all.ts';
export { ema, macd, rsi, sma } from './indicators/built-in.ts';
export {
  alligator,
  aroon,
  aroonOscillator,
  bearPower,
  bullPower,
  chandelierExit,
  vortex,
} from './indicators/direction.ts';
export { correlation } from './indicators/correlation.ts';
export { ichimoku } from './indicators/ichimoku.ts';
export { cci, stochastic, williamsR } from './indicators/momentum.ts';
export {
  accumulationDistribution,
  chaikinMoneyFlow,
  chaikinOscillator,
  easeOfMovement,
  forceIndex,
  priceVolumeTrend,
  volumeOscillator,
} from './indicators/money-flow.ts';
export { dema, hma, lsma, smma, tema, wma } from './indicators/more-averages.ts';
export {
  awesomeOscillator,
  balanceOfPower,
  chandeMomentum,
  connorsRsi,
  detrendedPrice,
  fisherTransform,
  stochasticRsi,
  trueStrength,
  ultimateOscillator,
} from './indicators/oscillators.ts';
export { alma, averagePrice, kama, vwma } from './indicators/other-averages.ts';
export { pivotPoints } from './indicators/pivot-points.ts';
export { coppock, kst, momentum, ppo, roc, trix } from './indicators/rates.ts';
export {
  bandwidth,
  choppiness,
  envelopes,
  historicalVolatility,
  massIndex,
  percentB,
  standardDeviation,
  ulcerIndex,
} from './indicators/spread.ts';
export { fractals, zigzag } from './indicators/swings.ts';
export { mfi, obv } from './indicators/traded.ts';
export { adx, parabolicSar, supertrend } from './indicators/trend.ts';
export { atr, bollingerBands, donchianChannels, keltnerChannels } from './indicators/volatility.ts';
export { vwap } from './indicators/vwap.ts';
export { defineIndicator } from './indicators/define.ts';
export type {
  About,
  Defined,
  DefinedLater,
  PlotFill,
  Indicator,
  IndicatorDefinition,
  InputDefinition,
  InputDefinitions,
  InputValues,
  Plot,
  InputValuesOf,
} from './indicators/define.ts';
export type { LaterAnswer, LaterIndicator, LaterRequest, PlotValues, ShownText } from './indicators/later.ts';
export type {
  ActiveIndicator,
  AnyIndicator,
  Available,
  IndicatorsLiveOptions,
  IndicatorsOptions,
  StartIndicator,
} from './indicators/options.ts';
export type { IndicatorSource, PartsInChart, SourceState } from './indicators/source.ts';
export type { ChartModule } from './module-types.ts';

/**
 * Shows indicators on the chart. Each of them can be there several times, and traders can change them, unless `controls` is
 * false. Throws for a wrong option.
 */
export function indicators<const A extends Available>(
  options: IndicatorsOptions<A, IndicatorSets<readonly PresetSet<Offered<A>>[]>> & { readonly sets: IndicatorSets },
): ChartModule<
  'indicators',
  IndicatorsApi<Offered<A>, A> & { readonly sets: SetsApi<Offered<A>> },
  { active: readonly ActiveIndicator[] }
>;
/** Without sets, or with ones that can be missing. */
export function indicators<
  const A extends Available,
  S extends IndicatorSets<readonly PresetSet<Offered<A>>[]> | undefined = undefined,
>(
  options: IndicatorsOptions<A, S>,
): ChartModule<
  'indicators',
  IndicatorsApi<Offered<A>, A> & (S extends IndicatorSets ? { readonly sets: SetsApi<Offered<A>> } : unknown),
  { active: readonly ActiveIndicator[] }
>;
export function indicators(
  options: IndicatorsOptions,
): ChartModule<'indicators', IndicatorsApi, { active: readonly ActiveIndicator[] }> {
  // The object itself, because a spread would lose what an instance has from its class.
  const first = withOptions({}, options ?? {});
  const { initial = [], sets: ofSets } = options;
  const start = startingList(initial);
  return {
    name: 'indicators',
    settings: { active: { default: start.active, read: readActive } },
    attach(chart) {
      const { settings, reportError } = chart;
      let current = first;
      let isOver = false;
      let controls: TraderControls | undefined; // made when they are wanted
      const store: ListStore = {
        get now() {
          return settings.now.active as readonly KeyedIndicator[];
        },
        get from() {
          return settings.from.active;
        },
        get opened() {
          return settings.opened;
        },
        set: (active, home) => settings.set({ active }, home),
      };
      const isOfPage = () => store.from === 'page';
      const canChange = () => !settings.fixed.includes('active');
      const hasMenu = () => current.controls && canChange();
      const tellFlaw = (at: number, why: Error, isShown: boolean) =>
        reportError(
          because(
            `Entry ${at} of ${isOfPage() ? '"initial"' : 'the saved list'} is ${isShown ? 'shown with defaults for what does not fit' : 'not shown'}`,
            why,
          ),
        );
      let early: { at: number; tell(): void }[] | undefined = [];
      let arrived = () => {}; // nobody shows them yet
      const catalog = new Catalog(() => arrived(), reportError);
      catalog.set(current.available);
      const flawed = (index: number, why: Error, isShown: boolean) => {
        const at = isOfPage() ? start.places[index]! : index;
        if (early) {
          early.push({ at, tell: () => tellFlaw(at, why, isShown) });
        } else {
          tellFlaw(at, why, isShown);
        }
      };
      const list = new ActiveList(singlesOf(current.available), store, flawed, catalog, current.denied);
      list.show();
      const undo = createUndo<ListItem, KeyedIndicator, UsedSet>(list, store);
      const sets = ofSets?.attach({ chart, list, store, catalog, undo, options: () => current, canChange, hasMenu });

      const partsOf = (source: IndicatorSource) => source.inChart?.(chart.scope());
      const doors = () =>
        current.available.filter(isSource).flatMap((source) => {
          const parts = partsOf(source);
          if (!parts?.open) {
            return [];
          }
          const unfinished = catalog.unfinishedOf(source).filter(({ id }) => parts.canOpen?.(id));
          return [{ prefix: source.prefix, unfinished, show: (id?: string) => parts.open?.(id) }];
        });
      const editorOf = (id: string) => {
        const source = current.available.filter(isSource).find(({ prefix }) => id.startsWith(prefix));
        const parts = source && partsOf(source);
        return parts?.open && parts.canOpen?.(id) ? () => parts.open?.(id) : undefined;
      };
      const lockOf = (id: string): Lock | undefined => {
        const { denied, onDenied } = current;
        const press = () => {
          try {
            onDenied!(id);
          } catch (cause) {
            reportError(because('"onDenied" threw', cause));
          }
        };
        return denied[id] ? { reason: denied[id], press: onDenied && press } : undefined;
      };
      const seat = meetIn('host', chart, () => follow());
      /** With those of a guest behind the single ones, so that both have the same headings. */
      const groups = (): readonly Group[] => {
        const [first, ...others] = catalog.groups;
        if (!seat.guest) {
          return catalog.groups;
        }
        const isSingle = first?.source === null;
        const single = {
          title: null,
          indicators: [...(isSingle ? first.indicators : []), ...seat.guest.entries],
          source: null,
          status: 'ready',
        } as const;
        return [single, ...(isSingle || !first ? others : [first, ...others])];
      };
      const follow = () => {
        seat.take(hasMenu() ? store : null);
        if (hasMenu()) {
          makeControls();
        }
        if (canChange()) {
          controls?.show(groups(), current.controls && current.place);
        } else {
          controls?.hide();
        }
      };
      const makeControls = () =>
        (controls ??= createTraderControls(chart, list, undo, {
          reload: (id) => catalog.reload(id),
          doors,
          editorOf,
          lockOf,
          sets,
          guest: () => seat.guest,
        }));
      /** Without a menu of ours they are made when the page opens one. */
      const openable = () => {
        if (isOver || !canChange()) {
          return;
        }
        if (!controls) {
          makeControls().show(groups(), false);
        }
        return controls;
      };
      follow();
      const look = {
        isShown: () => current.legend,
        actions: (item: ActiveItem, title: string) => (hasMenu() ? controls?.actions(item, title) : undefined),
        canRemove: canChange,
        remove: (key: string) => undo.remove(key),
        reload: (id: string) => catalog.reload(id),
        editorOf: (id: string) => (hasMenu() ? editorOf(id) : undefined),
        problemOf: (item: ActiveItem, problem: ShownText | null) => controls?.problemOf(item, problem),
      };
      const { watched, end: endStudies } = showIndicators(chart, list, look, {
        clock: systemClock,
        random: Math.random,
      });
      const undoRow = showIndicatorsUndo(
        chart,
        list,
        undo,
        { isOn: hasMenu, undo: () => controls?.undo() },
        systemClock,
      );
      const tell = tellInOrder(
        (active: readonly ShownIndicator[]) => current.onChange?.(active),
        reportError,
        'the indicators',
      );
      let told = store.now;
      list.watch(() => {
        // The same list can also come from somewhere else, and that is no news for the page.
        if (store.now === told) {
          return;
        }
        told = store.now;
        tell(list.entries.map(savedOf));
      });
      arrived = () => {
        list.refresh();
        follow();
        sets?.show();
      };
      let could = canChange();
      settings.watch(() => {
        list.show();
        if (canChange() === could) {
          return;
        }
        could = !could;
        follow();
        sets?.show();
        undoRow.show();
      });

      const addOnce = (id: string) => {
        if (isOver || !canChange() || list.entries.some(({ entry }) => entry.id === id)) {
          return;
        }
        const lock = lockOf(id);
        if (lock) {
          lock.press?.();
        } else {
          list.add(id);
        }
      };
      const inputsOf = (id: string) =>
        list.entries.flatMap(({ entry }) =>
          entry.id === id && isObject(entry.inputs) ? [entry.inputs as InputValues] : [],
        );
      const offer = () => {
        for (const each of current.available) {
          const parts = isSource(each) ? partsOf(each) : undefined;
          if (parts) {
            Object.assign(parts, { add: addOnce, inputsOf } satisfies PartsInChart);
          }
        }
      };
      // With another symbol the chart has another scope.
      chart.watch(offer);

      // In the order of the list, and last: they run code of the page.
      for (const { at, why } of isOfPage() ? start.flaws : []) {
        early.push({
          at,
          tell: () => reportError(at < 0 ? why : because(`Entry ${at} of "initial" is left out`, why)),
        });
      }
      const reports = early.sort((a, b) => a.at - b.at);
      early = undefined;
      for (const { tell } of reports) {
        tell();
      }

      const api = createApi(list, undo, watched, { get: () => controls, openable }, (changes) => {
        const before = current;
        const next = withOptions(current, changes);
        // A `validate` of the page may have destroyed the chart.
        if (isOver) {
          return;
        }
        current = next;
        const { available, denied } = current;
        if (available !== before.available) {
          catalog.set(available);
        }
        if (available !== before.available || denied !== before.denied) {
          list.setAvailable(singlesOf(available), denied);
        }
        if (available !== before.available) {
          offer();
        }
        follow();
        sets?.show();
        undoRow.show();
        chart.redraw();
      });
      if (sets) {
        Object.assign(api, { sets: sets.api });
      }
      const cleanup = () => {
        isOver = true;
        seat.leave();
        sets?.end();
        catalog.destroy();
        controls?.hide();
        endStudies();
        undoRow.end();
      };
      return { api, cleanup };
    },
  };
}
