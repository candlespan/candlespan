import type { Tabs } from '../../../src/scripts/tabs.ts';

let count = 0;

/** The tabs of one browser. One that asks for its lock has it at once. `end` closes a tab as a crash does: without a word to it. */
export class BrowserTabs {
  readonly held = new Set<string>();

  open = (): Tabs => {
    const { held } = this;
    const tab = `tab${++count}`;
    return {
      tab,
      hold: () => void held.add(tab),
      letGo: () => void held.delete(tab),
      async oneAtATime(before, work) {
        // As in a browser, which grants it later, and says who is there later still.
        await null;
        const known = before();
        const there = new Set(held);
        await null;
        work((each) => !there.has(each), known);
      },
    };
  };

  end(tab: string): void {
    this.held.delete(tab);
  }
}
