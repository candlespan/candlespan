import type { LayoutsHere, TextsHere } from '../layouts/types.ts';
import { pageHere } from './page.ts';
import { savedIn } from './saved.ts';
import { keysOf, ofWindow, put, type BrowserStorage } from './user.ts';

/** The end of what tells of changes in other tabs. */
export type HearsTabs = (changed: (key: string | null) => void) => () => void;

const ofPage: HearsTabs = (changed) => {
  const hears = ({ key, storageArea }: StorageEvent) => {
    if (storageArea === window.localStorage) {
      changed(key);
    }
  };
  window.addEventListener('storage', hears);
  return () => window.removeEventListener('storage', hears);
};

export function layoutsIn(user: string, browser: BrowserStorage = ofWindow, hears: HearsTabs = ofPage): LayoutsHere {
  const own = `${keysOf(user)}layouts/`;
  // Not below the others, or every move of a chart would look like a change of a layout.
  const here = `${keysOf(user)}layout-tab/`;
  const tab: TextsHere = {
    read: (name) => browser.session().getItem(here + name) ?? browser.local().getItem(here + name),
    write(name, text) {
      for (const storage of [browser.session(), browser.local()]) {
        put(storage, here + name, text);
      }
    },
  };
  return {
    all: {
      names() {
        const storage = browser.local();
        const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
        return keys.flatMap((key) => (key?.startsWith(own) ? key.slice(own.length) : []));
      },
      read: (name) => browser.local().getItem(own + name),
      write: (name, text) => put(browser.local(), own + name, text),
      // Null: all of it is gone.
      watch: (changed) => hears((key) => (key === null || key.startsWith(own)) && changed()),
    },
    tab,
    page: pageHere(),
    before: (chart) => savedIn(user, chart, browser),
  };
}
