import { reasonOf } from './reason-of.ts';
import { ChartError } from './types.ts';

export type OnError = (error: ChartError) => void;

/**
 * For what belongs to a page and to no chart, such as a store: its `onError` gets what that of a chart gets, a `module-error`
 * with the name of the module. It is asked for every time, because the page can change it. What it throws holds up nothing.
 */
export const pageErrors =
  (module: string, onError: () => OnError | undefined) =>
  (cause: unknown): void => {
    const error = new ChartError('module-error', `Module "${module}": ${reasonOf(cause)}`, { cause, module });
    try {
      (onError() ?? console.error)(error);
    } catch (thrown) {
      console.error('candlespan: onError threw', thrown, 'while reporting', error);
    }
  };
