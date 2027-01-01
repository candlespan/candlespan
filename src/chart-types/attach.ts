import type { ChartModule } from '../module-types.ts';
import type { Surface } from '../controls/surface.ts';
import { isObject, tellInOrder } from '../tell-page.ts';
import type { ChartState } from '../types.ts';
import type { ChartTypeDefinition, TypeSettings } from './define.ts';
import { guardType } from './guard.ts';
import { Levels } from './levels.ts';
import { createTypeMenu } from './menu.ts';
import {
  readChoice,
  startingChoice,
  withOptions,
  type ChartTypeLiveOptions,
  type ChartTypeOptions,
  type TypeChoice,
} from './options.ts';

/** `open()` shows the list of the types. */
export interface ChartTypeApi<T extends ChartTypeDefinition = ChartTypeDefinition> extends Surface {
  /** What was chosen. `chart.state.chartType` has what is shown: they differ after a type has failed. */
  readonly now: TypeChoice<T['id']>;
  /**
   * What `now` and `onChange` give fits too. The one that is chosen already changes nothing, but one that has failed is
   * tried again. `level` is the price of a type that needs one, such as the baseline, for the symbol that the chart has
   * now. Without it such a type keeps its price while it is chosen.
   */
  use(type: T['id'] | TypeChoice<T['id']>, options?: { readonly level?: number | undefined }): void;
  /** What is missing stays as it is, `undefined` puts an option back to its default. `available` has none. */
  update(options: Partial<ChartTypeLiveOptions<T>>): void;
}

/** What a trader can set in it. */
export interface ChartTypeSettings<Id extends string = string> {
  now: TypeChoice<Id>;
}

/** Lets a trader see the same prices as candles, bars, a line and so on. Throws for a wrong option. */
export function chartType<const T extends ChartTypeDefinition>(
  options: ChartTypeOptions<T>,
): ChartModule<'chartType', ChartTypeApi<T>, ChartTypeSettings<T['id']>>;
export function chartType(options: ChartTypeOptions): ChartModule<'chartType', ChartTypeApi, ChartTypeSettings> {
  const first = withOptions({}, options);
  const { choice, flaw } = startingChoice(first.available, options.initial);
  return {
    name: 'chartType',
    title: 'Chart type',
    settings: { now: { default: choice, read: readChoice } },
    attach(chart) {
      const { settings } = chart;
      let current = first;
      /** The first one stands in for one that is not on offer now. */
      const wanted = () => current.available.find(({ id }) => id === settings.now.now.id) ?? current.available[0]!;
      let chosen = wanted();
      const levels = new Levels(chart, (id, level) => api.use(id, { level }));
      let level = levels.read(chosen, settings.now.now);
      const choice = (): TypeChoice => ({ id: chosen.id, ...(level && { level }) });
      let told = JSON.stringify(choice());
      let state: ChartState;
      const failed = new Set<string>();
      /** What stands there now, another object for each try. None after a failure. */
      let shown: (Omit<TypeSettings, 'level'> & { type: ChartTypeDefinition; menu: boolean }) | undefined;

      const list = createTypeMenu(chart, (id, opener) => {
        const type = current.available.find((each) => each.id === id);
        // Nothing changes yet: nobody should see it at a price that was not chosen.
        if (!type?.level || !levels.ask(type, opener)) {
          api.use(id);
        }
      });
      /** For the trader, in the language of the chart. */
      const showTexts = () => {
        const { controls, available, place } = current;
        chart.notice(failed.has(chosen.id) ? chart.text('{module}: error', { module: chart.text(chosen.name) }) : null);
        const hasChoice = available.length > 1 || available[0]!.level;
        const opener = list.showTypes(
          hasChoice && !settings.fixed.includes('now') ? { available, chosen, failed } : null,
          controls && place,
        );
        levels.follow(state, available, opener);
      };

      const show = () => {
        const { color, lineWidth } = current;
        const type = chosen;
        if (failed.has(type.id)) {
          return;
        }
        const now = { type, color, lineWidth, menu: type.level === true && current.controls };
        if (shown && Object.entries(now).every(([name, value]) => shown![name as keyof typeof now] === value)) {
          return;
        }
        shown = now;
        const fail = (error: Error) => {
          // One that was replaced can fail later, as a promise of its `draw`.
          if (shown !== now) {
            return;
          }
          shown = undefined;
          failed.add(type.id);
          chart.setType(null);
          showTexts();
          // Last, because the page hears of it, and may pick another type.
          chart.reportError(error);
        };
        const layer =
          type.layer && guardType(levels.layer(type, now.menu), { color, lineWidth, level: null }, chart.text, fail);
        // It has failed in there, or its code has picked another one.
        if (shown !== now) {
          return;
        }
        const { id, name, derived } = type;
        chart.setType(layer && { id, name, derived, layer });
      };

      const tell = tellInOrder((choice: TypeChoice) => current.onChange?.(choice), chart.reportError, 'the chart type');
      const follow = () => {
        const type = wanted();
        // Another one gets a new try.
        if (type !== chosen) {
          failed.delete(type.id);
        }
        chosen = type;
        const next = levels.read(type, settings.now.now);
        if (next !== level) {
          chart.redraw();
        }
        level = next;
        show();
        showTexts();
        // The page may have picked another one meanwhile. Then this is called again.
        const now = JSON.stringify(choice());
        if (now === told || chosen !== wanted()) {
          return;
        }
        told = now;
        tell(choice());
      };

      if (flaw && settings.from.now === 'page') {
        chart.reportError(flaw);
      }
      show();
      // Before `settings`, whose first call needs it. The texts are in its language.
      chart.watch((next) => {
        state = next;
        showTexts();
      });
      settings.watch(follow);

      const api: ChartTypeApi = {
        get isOpen() {
          return list.isOpen;
        },
        open: (at) => list.open(at),
        close: () => list.close(),
        get now() {
          return choice();
        },
        use(type, { level: price } = {}) {
          const { id, level: saved }: TypeChoice = isObject(type) ? type : { id: type };
          const { available } = current;
          const found = available.find((each) => each.id === id);
          if (found) {
            if (price !== undefined && !found.level) {
              throw new TypeError(`chartType: "${id}" takes no level`);
            }
            if (price !== undefined && !Number.isFinite(price)) {
              throw new RangeError(`chartType: "level" must be a price, got ${price}`);
            }
            const isRetry = failed.delete(id);
            const next = !found.level
              ? undefined
              : price !== undefined
                ? levels.make(price)
                : (saved ?? (found === chosen ? level : undefined));
            // Other fields belong to the type that was picked before.
            settings.set({ now: { id, ...(next && { level: next }) } });
            // Nobody else calls it for a choice that is stored already.
            if (isRetry) {
              follow();
            }
            return;
          }
          const ids = available.map((each) => each.id).join(', ');
          throw new RangeError(`chartType: "${id}" is not available. Available: ${ids}`);
        },
        update(changes) {
          current = withOptions(current, changes);
          failed.clear();
          follow();
        },
      };
      const cleanup = () => {
        // What fails from now on is of a type that was left.
        shown = undefined;
        list.show(null, false);
      };
      return { api, cleanup };
    },
  };
}
