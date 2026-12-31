import { untrack } from 'svelte';
import { fromAction, type Attachment } from 'svelte/attachments';
import { readonly, writable, type Readable } from 'svelte/store';
import {
  createChart,
  type AnyModule,
  type Chart,
  type ChartOptions,
  type ChartState,
  type ModuleEntry,
} from '../index.ts';
import { changesBetween, readOptions } from '../wrappers/changes.ts';

/** What goes onto the element, and two stores that only the chart writes. Both have null while there is no chart. */
export interface AttachedChart<E extends ModuleEntry = ModuleEntry> {
  /** For one element at a time: `<div {@attach attach}></div>`. */
  readonly attach: Attachment<HTMLElement>;
  readonly chart: Readable<Chart<E> | null>;
  /** `chart.state`, and what `onChange` told last. No price is in it. */
  readonly state: Readable<ChartState | null>;
}

interface Running {
  readonly chart: Chart<ModuleEntry>;
  /** Gives the chart the `onReadout` of the page, or takes it away. */
  listen(): void;
}

/**
 * A chart in an element of the page. It is there when the element is, and goes with it. `getOptions` runs again when
 * something that it has read changes, and the chart gets what is different then. So create a datafeed and modules outside of it.
 */
export function chartAttachment<const E extends ModuleEntry = AnyModule | (() => any) | { title: string; load(): any }>(
  getOptions: () => ChartOptions<E>,
): NoInfer<AttachedChart<E>>;
// Inside, all modules are alike. Only the caller knows which ones they are.
export function chartAttachment(getOptions: () => ChartOptions): AttachedChart {
  const shown = writable<Chart<ModuleEntry> | null>(null);
  const state = writable<ChartState | null>(null);
  // An element that fades out still has its chart while the next one is there already, and Svelte may bring it back. The
  // stores and the handlers of the page have the last one.
  let running: readonly Running[] = [];
  const show = () => {
    const chart = running.at(-1)?.chart ?? null;
    shown.set(chart);
    state.set(chart && chart.state);
  };

  const run = (host: HTMLElement, first: ChartOptions) => {
    const isShown = () => running.at(-1) === own;
    let newest = first;
    let save = first.onSave;

    // The same ones for as long as the chart lives, so a new handler of the page is no change for it.
    const callbacks = {
      onChange: (now) => {
        if (!isShown()) {
          return;
        }
        state.set(now);
        newest.onChange?.(now);
      },
      onError: (error) => (newest.onError ?? console.error)(error), // the default of the chart
    } satisfies Partial<ChartOptions>;
    const tellSave: ChartOptions['onSave'] = (now, before) => save?.(now, before);
    // `onSave` only while there is one: the chart takes what it has told for stored.
    const optionsOf = (options: ChartOptions): ChartOptions => ({
      ...options,
      ...callbacks,
      onSave: options.onSave && tellSave,
    });

    // What the page gave last. A module may have changed that in the chart since then.
    let given = optionsOf(first);
    const chart = createChart(host, given);
    const own: Running = {
      chart,
      // The chart tells the prices that it shows once more to one that comes back.
      listen: () => chart.update({ onReadout: isShown() ? given.onReadout : undefined }),
    };

    const update = (options: ChartOptions) => {
      newest = options;
      // One that was taken away still takes what changes before the chart has heard of that, or nobody would.
      save = options.onSave ?? save;
      const next = optionsOf(options);
      chart.update({ ...changesBetween(given, next), ...(!isShown() && { onReadout: undefined }) });
      given = next; // only now: a change that the chart refuses counts again with the next one
    };
    const destroy = () => {
      chart.destroy();
      const wasShown = isShown();
      running = running.filter((each) => each !== own);
      if (!wasShown) {
        return;
      }
      running.at(-1)?.listen();
      show();
    };

    const before = running.at(-1);
    running = [...running, own];
    before?.listen();
    try {
      show();
    } catch (error) {
      destroy(); // by a subscriber of the page, and Svelte would never end the chart
      throw error;
    }
    // Not tracked, or what a handler of the page reads would count as read by `getOptions`.
    return { update: (options: ChartOptions) => untrack(() => update(options)), destroy };
  };
  // An attachment of its own would make another chart whenever an option changes.
  return { attach: fromAction(run, () => readOptions(getOptions())), chart: readonly(shown), state: readonly(state) };
}
