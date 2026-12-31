import type { ModuleChart } from './module-types.ts';
import { reasonOf } from './reason-of.ts';
import type { SettingsApi } from './settings-types.ts';

/**
 * What the page gets of a module with settings. A listener of the page that throws is reported, and the module stays: it
 * can do nothing about it.
 */
export function settingsApi<Set extends object>({
  settings,
  reportError,
}: Pick<ModuleChart<Set>, 'settings' | 'reportError'>): SettingsApi<Set> {
  let listeners: readonly (() => void)[] = [];
  settings.watch(() => {
    for (const listener of listeners) {
      if (listeners.includes(listener)) {
        listener();
      }
    }
  });
  return {
    get now() {
      return settings.now;
    },
    get from() {
      return settings.from;
    },
    watch(listener) {
      // One of its own for each call, also of the same function.
      const own = () => {
        try {
          listener();
        } catch (cause) {
          reportError(new Error(`A listener of the settings threw: ${reasonOf(cause)}`, { cause }));
        }
      };
      listeners = [...listeners, own];
      own();
      return () => void (listeners = listeners.filter((each) => each !== own));
    },
    set: (changes, home) => settings.set(changes, home),
    update: (changes) => settings.setDefaults(changes),
  };
}
