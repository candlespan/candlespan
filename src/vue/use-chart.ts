import {
  effectScope,
  markRaw,
  onMounted,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from 'vue';
import {
  createChart,
  type AnyModule,
  type Chart,
  type ChartOptions,
  type ChartState,
  type ModuleEntry,
} from '../index.ts';
import { changesBetween, readOptions } from '../wrappers/changes.ts';

/** Two refs that only the chart writes. Both are null while there is none. */
export interface UsedChart<E extends ModuleEntry = ModuleEntry> {
  readonly chart: Readonly<ShallowRef<Chart<E> | null>>;
  /** `chart.state`, and what `onChange` told last. No price is in it. */
  readonly state: Readonly<ShallowRef<ChartState | null>>;
}

/** A chart that runs, and what the page gave it last. A module may have changed that in the chart since then. */
interface Running {
  readonly host: HTMLElement;
  readonly chart: Chart<ModuleEntry>;
  given: ChartOptions;
}

/**
 * A chart in an element of the component. It is there when `onMounted` runs, and goes with the element or the component.
 * `getOptions` runs again when something that it has read changes, and the chart gets what is different then. So create a
 * datafeed and modules outside of it.
 */
export function useChart<const E extends ModuleEntry = AnyModule | (() => any) | { title: string; load(): any }>(
  host: MaybeRefOrGetter<HTMLElement | null | undefined>,
  getOptions: () => ChartOptions<E>,
): NoInfer<UsedChart<E>>;
// Inside, all modules are alike. Only the caller knows which ones they are.
export function useChart(
  host: MaybeRefOrGetter<HTMLElement | null | undefined>,
  getOptions: () => ChartOptions,
): UsedChart {
  const chart = shallowRef<Chart<ModuleEntry> | null>(null);
  const state = shallowRef<ChartState | null>(null);
  let running: Running | undefined;
  let newest: ChartOptions;
  let save: ChartOptions['onSave'];

  // The same ones for as long as the chart lives, so a new handler of the page is no change for it.
  const callbacks = {
    onChange: (now) => {
      state.value = now;
      newest.onChange?.(now);
    },
    onError: (error) => (newest.onError ?? console.error)(error), // the default of the chart
  } satisfies Partial<ChartOptions>;
  const tellSave: ChartOptions['onSave'] = (now, before) => save?.(now, before);

  const start = (host: HTMLElement, given: ChartOptions) => {
    // A store of the page may make a proxy of all it gets, and a chart cannot draw through one.
    running = { host, given, chart: markRaw(createChart(host, given)) };
    chart.value = running.chart;
    state.value = running.chart.state;
  };
  const end = () => {
    const last = running;
    running = undefined;
    last?.chart.destroy();
    chart.value = state.value = null;
  };
  const follow = (host: HTMLElement, options: ChartOptions) => {
    newest = options;
    // One that was taken away still takes what changes before the chart has heard of that, or nobody would.
    save = options.onSave ?? save;
    // Only while there is one: the chart takes what it has told for stored.
    const given = { ...options, ...callbacks, onSave: options.onSave && tellSave };
    if (!running) {
      return start(host, given);
    }
    running.chart.update(changesBetween(running.given, given));
    running.given = given; // only now: a change that the chart refuses counts again with the next one
  };

  // Ends with the scope that this is called in, which can be one of the page and shorter than the component.
  const scope = effectScope();
  // Not on a server.
  onMounted(() => {
    // After the watchers of the component have stopped, so what they have done with the chart ends before it.
    onScopeDispose(() => scope.stop());
    if (!scope.active) {
      return;
    }
    scope.run(() => {
      onScopeDispose(end);
      watch(
        () => {
          const element = toValue(host);
          return element ? ([element, readOptions(getOptions())] as const) : null;
        },
        (next) => {
          if (next === undefined) {
            return; // `getOptions` has thrown, and Vue has told the app
          }
          if (running && running.host !== next?.[0]) {
            end();
          }
          if (next) {
            follow(...next);
          }
        },
        { immediate: true, flush: 'post' }, // after the rendering, so with the element that is there then
      );
    });
  });
  return { chart, state };
}
