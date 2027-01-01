import { ownValue, sameJson } from '../json.ts';
import { placeIn } from '../keeping/place-in.ts';
import { together } from '../keeping/together.ts';
import type { SavedChart } from '../module-apis.ts';
import { because, isObject } from '../tell-page.ts';
import type { ChartState, LastView } from '../types.ts';
import { keysOf, ofWindow, put, type BrowserStorage, type PlainStorage } from './user.ts';

export interface SavedHere {
  /** For `saved`. The newest one, read again when it is asked for. */
  readonly saved: SavedChart;
  /** For `onSave`. Puts together what this chart and another tab have changed. Throws when the browser does not store it. */
  readonly save: (saved: SavedChart, before: SavedChart) => void;
  /** Where this tab was, or else the last one. Null: never here, or it cannot be used. The page decides whether it follows. */
  readonly last: LastView | null;
  /** For `onChange`. Never throws. */
  readonly moved: (state: Pick<ChartState, 'symbol' | 'interval' | 'barWidth'>) => void;
}

const VERSION = 1;

function parsed(text: string | null): unknown {
  try {
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Undefined for what cannot be read, and for what `run` cannot get at: a closed storage throws, or is null. */
function attempt<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}

export function savedIn(user: string, chart: string, browser: BrowserStorage = ofWindow): SavedHere {
  const own = keysOf(user);
  if (typeof chart !== 'string' || !chart) {
    throw new TypeError('localSaved: "chart" has to be a text that is not empty');
  }
  const keys = { layout: `${own}chart/${chart}`, person: `${own}person` };
  const homes = ['layout', 'person'] as const;
  const place = `${own}place/${chart}`;
  let isMissing = false; // the last place, in the storage of the browser

  return {
    get saved() {
      const parts = homes.flatMap((home) => {
        const text = attempt(() => browser.local().getItem(keys[home])) ?? null;
        if (text === null) {
          return [];
        }
        const stored = parsed(text);
        // What is no text of ours goes on as it is: the chart says that it is not used, and starts.
        return [[home, ownValue(stored, 'version') === VERSION ? ownValue(stored, 'settings') : text]];
      });
      return Object.fromEntries(parts) as SavedChart;
    },
    save(now, before) {
      let isNewer = false;
      try {
        const texts = homes.map((home) => browser.local().getItem(keys[home]));
        const files = texts.map(parsed);
        isNewer = files.some((file) => Number(ownValue(file, 'version')) > VERSION);
        if (isNewer) {
          throw new Error('The settings in this browser are of a newer version of this page, and stay as they are');
        }
        const fitting = files.map((file) => (ownValue(file, 'version') === VERSION ? (file as object) : {}));
        const theirs = homes
          .map((home, i) => [home, ownValue(fitting[i], 'settings')] as const)
          .filter(([, part]) => isObject(part));
        const stored = Object.fromEntries(theirs) as SavedChart;
        const next = together(before, now, stored);
        try {
          homes.forEach((home, i) => {
            const settings = next[home] ?? {};
            if (sameJson(settings, stored[home] ?? {})) {
              return;
            }
            browser.local().setItem(keys[home], JSON.stringify({ ...fitting[i], version: VERSION, settings }));
          });
        } catch (cause) {
          // Both or none: the chart takes none of it for stored, and would not take back what it has not told.
          homes.forEach((home, i) => attempt(() => put(browser.local(), keys[home], texts[i] ?? null)));
          throw cause;
        }
      } catch (cause) {
        throw isNewer ? cause : because('This browser did not store it', cause);
      }
    },
    get last() {
      for (const storage of [browser.session, browser.local]) {
        const found = placeIn(attempt(() => storage().getItem(place)) ?? null);
        if (found) {
          return found;
        }
      }
      return null;
    },
    moved({ symbol, interval, barWidth }) {
      const text = JSON.stringify({ symbol, interval, barWidth });
      const store = (storage: () => PlainStorage) => attempt(() => (storage().setItem(place, text), true)) ?? false;
      if (!isMissing && attempt(() => browser.session().getItem(place)) === text) {
        return;
      }
      // Without room for the new one, the old one of this tab would hide it.
      if (!store(browser.session)) {
        attempt(() => browser.session().removeItem(place));
      }
      isMissing = !store(browser.local);
    },
  };
}
