import { buttonSettings, pageButton, type ButtonOptions, type ButtonSettings } from './controls/page-button.ts';
import type { ChartModule, ModuleChart } from './module-types.ts';
import type { ChartState } from './types.ts';

export type { ButtonLook } from './controls/action-button.ts';
export type { ButtonOptions } from './controls/page-button.ts';
export type { ChartModule } from './module-types.ts';

/** What a button of the page can do with the chart that it stands at. */
export interface ButtonChart extends Pick<ModuleChart, 'text' | 'update'> {
  /** As it is now. */
  readonly state: ChartState;
}

export interface CustomButtonOptions<Name extends string = string> extends ButtonOptions {
  /** The key of its API, as in `chart.modules.help`. Each button in a chart needs one of its own. */
  name: Name;
  /**
   * Until a promise that it returns ends, the button is busy and cannot be pressed again. What it throws reaches
   * `onError`. `signal` aborts when the button or the chart goes.
   */
  onPress(chart: ButtonChart, signal: AbortSignal): unknown;
  /** Makes it a switch, that is on or off. */
  pressed?: boolean | undefined;
}

export interface CustomButtonApi {
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(changes: Partial<Omit<CustomButtonOptions, 'name'>>): void;
  focus(): void;
}

type Options = Omit<CustomButtonOptions, 'name'>;
type Settings = ButtonSettings & Pick<Options, 'onPress'>;

function withOptions(name: string, current: Settings | undefined, changes: Partial<Options>): Settings {
  const wrong = (reason: string) => new TypeError(`customButton "${name}": ${reason}`);
  if (typeof changes !== 'object' || changes === null) {
    throw wrong('options must be an object');
  }
  const { onPress: _, ...own } = changes;
  const { onPress, ...before } = current ?? ({} as Partial<Settings>);
  const next = 'onPress' in changes ? changes.onPress : onPress;
  const settings = buttonSettings(wrong, before, own as Partial<ButtonSettings>);
  if (typeof next !== 'function') {
    throw wrong('"onPress" must be a function');
  }
  return { ...settings, onPress: next };
}

const isPromise = (result: unknown): result is PromiseLike<unknown> =>
  typeof (result as Partial<PromiseLike<unknown>> | null)?.then === 'function';

/** A button of the page at the chart. Throws for a wrong option. */
export function customButton<const Name extends string>({
  name,
  ...options
}: CustomButtonOptions<Name>): ChartModule<Name, CustomButtonApi> {
  if (typeof name !== 'string' || !name) {
    throw new TypeError('customButton: "name" must be a text');
  }
  const initial = withOptions(name, undefined, options);
  return {
    name,
    attach(module) {
      const { reportError, text, update, watch } = module;
      let settings = initial;
      let state: ChartState | undefined;
      let busy = false;
      const life = new AbortController();
      const chart: ButtonChart = Object.freeze({
        get state() {
          return state!;
        },
        text,
        update,
      });
      const press = async () => {
        try {
          const result = settings.onPress(chart, life.signal);
          if (!isPromise(result)) {
            return;
          }
          busy = true;
          show();
          await result;
        } catch (error) {
          // What the signal has stopped is no failure.
          if (!life.signal.aborted) {
            reportError(error);
          }
        } finally {
          busy = false;
          if (!life.signal.aborted) {
            show();
          }
        }
      };
      const button = pageButton(module, () => void press());
      const show = () => button.show(settings, { busy });

      watch((next) => {
        const isSpoken = next.language === state?.language;
        state = next;
        if (!isSpoken) {
          show();
        }
      });
      return {
        api: {
          update(changes) {
            settings = withOptions(name, settings, changes);
            show();
          },
          focus: () => button.element.focus(),
        },
        cleanup: () => life.abort(),
      };
    },
  };
}
