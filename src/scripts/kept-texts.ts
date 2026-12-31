import { because, isObject } from '../tell-page.ts';
import type { Tabs } from './tabs.ts';
import type { ScriptId, UnsavedText, Unsent } from './types.ts';

export interface KeptTextsAround {
  readonly unsent: Unsent<UnsavedText> | null;
  readonly tabs: Tabs;
  readonly report: (error: unknown) => void;
}

const isText = (entry: unknown): entry is UnsavedText => {
  const { source, basedOn } = Object(entry) as Record<keyof UnsavedText, unknown>;
  return isObject(entry) && typeof source === 'string' && (basedOn === null || typeof basedOn === 'string');
};

/** Texts that are not saved, over the end of the page. Each tab has entries of its own, so two of them never write the same one. */
export class KeptTexts {
  private readonly there = new Set<ScriptId>();
  private readonly failed = new Set<ScriptId>();
  /** Entries of tabs that are gone for which this one has had no room, and the script that each of them is here. */
  private readonly left = new Map<string, ScriptId>();
  private readonly told = new Set<string>();
  private isEnded = false;

  constructor(private readonly around: KeptTextsAround) {}

  /** False: a text ends with the page. */
  get hasAll(): boolean {
    return this.around.unsent !== null && !this.failed.size;
  }

  /** With every change, because the page can end right after it. False: it is not kept, or not as it is now. */
  keep(id: ScriptId, text: UnsavedText | null): boolean {
    const { unsent, tabs } = this.around;
    if (!unsent) {
      return false;
    }
    this.failed.delete(id);
    if (!text && !this.there.has(id)) {
      return this.clear(id);
    }
    // First, or the next page could take it for one of a tab that is gone.
    if (text && !this.isEnded) {
      tabs.hold();
    }
    try {
      unsent.write(`${tabs.tab}/${id}`, text);
      if (text) {
        this.there.add(id);
      } else {
        this.there.delete(id);
      }
    } catch (cause) {
      if (text) {
        this.failed.add(id);
      }
      this.tell('a text that is not saved could not be kept in "unsent"', cause);
    }
    if (!this.there.size) {
      tabs.letGo();
    }
    return !this.failed.has(id) && this.clear(id);
  }

  /** This tab has it, or nobody needs it any more. */
  private clear(id: ScriptId): true {
    for (const [key, own] of this.left) {
      if (own !== id) {
        continue;
      }
      this.left.delete(key);
      try {
        this.around.unsent!.write(key, null);
      } catch (cause) {
        this.tell('a text could not be taken out of "unsent"', cause);
      }
    }
    return true;
  }

  /** What tabs that are gone have left. `take` keeps it as a text of this tab, and gives the script that it is now. */
  async takeOver(take: (id: ScriptId, text: UnsavedText, isHere: boolean) => ScriptId): Promise<void> {
    const { unsent, tabs } = this.around;
    if (!unsent) {
      return;
    }
    try {
      const keys = () => new Set(Object.keys(unsent.read()));
      await tabs.oneAtATime(keys, (isGone, before) => {
        if (this.isEnded) {
          return;
        }
        for (const [key, entry] of Object.entries<unknown>(unsent.read())) {
          // The name of a tab has no slash, and an id can have some.
          const [tab = '', ...rest] = key.split('/');
          const id = rest.join('/');
          // One that has come meanwhile is of a tab that began too late to be asked for.
          if (tab === tabs.tab || !before.has(key) || !isGone(tab)) {
            continue;
          }
          if (!isText(entry) || !id.startsWith('script:')) {
            this.tell(`a text in "unsent" cannot be read: ${key}`);
            continue;
          }
          const here = this.left.get(key);
          const text = { source: entry.source, basedOn: entry.basedOn };
          const own = take(here ?? (id as ScriptId), text, here !== undefined);
          if (this.failed.has(own)) {
            this.left.set(key, own);
          } else {
            unsent.write(key, null);
          }
        }
      });
    } catch (cause) {
      this.tell('"unsent" could not be read', cause);
    }
  }

  /** They stay for the next page, or the next sign-in on this one. */
  end(): void {
    this.isEnded = true;
    this.around.tabs.letGo();
  }

  private tell(what: string, cause?: unknown): void {
    if (this.told.has(what)) {
      return;
    }
    this.told.add(what);
    this.around.report(because(what, cause));
  }
}
