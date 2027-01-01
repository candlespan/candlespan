import { newKey } from '../new-key.ts';
import { because, isObject } from '../tell-page.ts';
import { isTime } from '../time/is-time.ts';
import { KeptTexts, type KeptTextsAround } from './kept-texts.ts';
import type { SavingAround } from './saving.ts';
import { texts } from './texts.ts';
import type {
  EarlierText,
  NotStored,
  RemoveResult,
  SaveResult,
  ScriptEditing,
  ScriptId,
  StoredScript,
  Trial,
  UnsavedText,
} from './types.ts';

export interface WritingAround extends Omit<SavingAround, 'signal'>, KeptTextsAround {
  /** Unix milliseconds, for the ids. */
  readonly time: () => number;
  /** The newest version that this page knows. */
  readonly storedOf: (id: ScriptId) => StoredScript | undefined;
  /** It is stored now. */
  readonly put: (script: StoredScript) => void;
  /** It is stored no longer. */
  readonly drop: (id: ScriptId) => void;
  /** Another version is stored than this page knows. */
  readonly reload: () => void;
  /** `unsaved` is another object now. */
  readonly changed: () => void;
}

/** Milliseconds. A browser can still count a tab that was closed just now. */
const SECOND_LOOK = 1000;

const isEarlier = (text: unknown): text is EarlierText => {
  const { version, at: time, source } = Object(text) as Record<keyof EarlierText, unknown>;
  return Number.isInteger(version) && isTime(time) && typeof source === 'string';
};

/** The texts that are not saved, and one save of a script after the other. What a save does is loaded with the first one. */
export class ScriptWriting implements ScriptEditing {
  unsaved: Readonly<Record<ScriptId, UnsavedText>> = {};
  private readonly saves = new Map<ScriptId, Promise<unknown>>();
  /** What the last save or delete of here that has worked has left of a script. Another object each time. */
  private readonly left = new Map<ScriptId, { readonly versionId: string | null }>();
  private readonly end = new AbortController();
  private readonly kept: KeptTexts;
  /** What nobody has changed yet of the examples. */
  private readonly examples = new Map<ScriptId, string>();
  /** Texts of tabs that are gone. */
  private readonly arrived = new Set<ScriptId>();
  /** Those that a list has had since their save began. */
  private readonly seen = new Set<ScriptId>();

  constructor(private readonly around: WritingAround) {
    this.kept = new KeptTexts(around);
  }

  get keepsUnsaved(): boolean {
    return this.kept.hasAll;
  }

  /** With the first list. */
  takeOver(): void {
    const look = async () => {
      const [before, keptAll] = [this.unsaved, this.keepsUnsaved];
      await this.kept.takeOver((id, text, isHere) => this.arrive(id, text, isHere));
      if (this.unsaved === before && this.keepsUnsaved === keptAll) {
        return;
      }
      this.listed();
      this.around.changed();
    };
    void look();
    const stop = this.around.clock.after(SECOND_LOOK, () => void look());
    this.end.signal.addEventListener('abort', stop);
  }

  /** The list is another one. A text that arrived can be stored already: its page ended before it knew. */
  listed(): void {
    for (const id of this.saves.keys()) {
      if (this.around.storedOf(id)) {
        this.seen.add(id);
      }
    }
    for (const id of this.arrived) {
      const source = this.unsaved[id]?.source;
      if (source !== undefined && (source !== this.around.storedOf(id)?.source || this.saves.has(id))) {
        continue;
      }
      this.arrived.delete(id);
      if (source !== undefined) {
        this.keep(id, null);
      }
    }
  }

  create(source: string, isExample = false): ScriptId {
    const id = this.newId();
    if (isExample) {
      this.examples.set(id, source);
    }
    this.set(id, { source, basedOn: null });
    return id;
  }

  write(id: ScriptId, source: string | null, madeFrom?: string | null): void {
    const stored = this.around.storedOf(id);
    if (stored?.author !== undefined) {
      throw new Error(`scripts: "${id}" belongs to ${stored.author}`);
    }
    const before = this.unsaved[id];
    // With a version it was there, and has been deleted somewhere else: the next save says so. With null it begins anew.
    if (!before && !stored && madeFrom === undefined) {
      throw new RangeError(`scripts: there is no "${id}"`);
    }
    // null is an answer too: made from nothing, whatever is stored now.
    // The text of before can be stored by now, as after a save whose answer was lost: this one is made from that version.
    const isFromStored = before ? before.source === stored?.source : madeFrom === undefined;
    const basedOn = isFromStored ? stored!.versionId : before ? before.basedOn : (madeFrom ?? null);
    // A save on its way can store another text, and then this one is the newer one.
    if (source === null || (!this.saves.has(id) && this.isStored(id, { source, basedOn }))) {
      this.set(id, null);
    } else if (source !== before?.source) {
      this.set(id, { source, basedOn });
    }
  }

  save(id: ScriptId, trial: Trial): Promise<SaveResult> {
    // The text of the press and what it was made from, whatever is typed while an earlier save is on its way.
    const stored = this.around.storedOf(id);
    // Its own null counts: it was made from nothing, and does not know what is stored now.
    const { source, basedOn } = this.unsaved[id] ?? { source: stored?.source, basedOn: stored?.versionId ?? null };
    if (typeof source !== 'string') {
      return Promise.reject(new RangeError(`scripts: there is no text of "${id}"`));
    }
    return this.inTurn(id, basedOn, (madeFrom) => this.saveNow(id, { source, basedOn: madeFrom }, trial));
  }

  async remove(id: ScriptId): Promise<RemoveResult> {
    const { storage, storedOf } = this.around;
    const stored = storedOf(id);
    if (stored?.author !== undefined) {
      throw new Error(`scripts: "${id}" belongs to ${stored.author}`);
    }
    if (!stored && !this.unsaved[id]) {
      throw new RangeError(`scripts: there is no "${id}"`);
    }
    if (stored && !storage.remove) {
      throw new Error('scripts: "storage" has no "remove"');
    }
    return this.inTurn(id, stored?.versionId ?? null, (madeFrom) => this.removeNow(id, madeFrom));
  }

  async earlier(id: ScriptId, signal: AbortSignal): Promise<readonly EarlierText[]> {
    const { storage, storedOf } = this.around;
    if (!storage.earlier) {
      throw new Error('scripts: "storage" has no "earlier"');
    }
    signal.throwIfAborted();
    // The sign out ends it too. Without AbortSignal.any, which Safari 17.0 does not have.
    const own = new AbortController();
    const both = [signal, this.end.signal];
    for (const each of both) {
      each.addEventListener('abort', () => own.abort(each.reason), { signal: own.signal });
    }
    let texts: unknown;
    try {
      texts = await storage.earlier(id, own.signal);
      own.signal.throwIfAborted();
    } finally {
      // Takes the listeners away.
      own.abort();
    }
    if (!Array.isArray(texts) || !texts.every(isEarlier)) {
      throw new TypeError('it gave no list of texts with "version", "at" and "source"');
    }
    const sorted = texts
      .map(({ version, at: time, source }) => ({ version, at: time, source }))
      .sort((a, b) => b.version - a.version);
    // The text of now can be there too, also more than once.
    const first = sorted.findIndex(({ source }) => source !== storedOf(id)?.source);
    return first < 0 ? [] : sorted.slice(first);
  }

  /**
   * Saves and deletes of one script wait for each other. `seen`: the version of the press. `work` gets that one, or what one of here has
   * left since then. Never what a list has brought meanwhile, because nobody has seen that at the press.
   */
  private inTurn<T>(id: ScriptId, seen: string | null, work: (madeFrom: string | null) => Promise<T>): Promise<T> {
    const before = this.left.get(id);
    const next = () => {
      // The trader can have signed out before its turn.
      this.end.signal.throwIfAborted();
      const left = this.left.get(id);
      return work(left === before ? seen : left!.versionId);
    };
    const done = (this.saves.get(id) ?? Promise.resolve()).then(next, next).finally(() => {
      if (this.saves.get(id) !== done) {
        return;
      }
      this.saves.delete(id);
      const now = this.unsaved[id];
      if (now && this.isStored(id, now)) {
        this.set(id, null);
      }
    });
    this.saves.set(id, done);
    return done;
  }

  destroy(): void {
    this.end.abort(new Error('scripts: used after destroy()'));
    this.kept.end();
  }

  private async removeNow(id: ScriptId, madeFrom: string | null): Promise<RemoveResult> {
    const stored = this.around.storedOf(id);
    if (stored && stored.versionId !== madeFrom) {
      return { type: 'newer', script: stored };
    }
    const wrong = stored && (await this.asks(id, (saving, around) => saving.removeScript(stored, around)));
    if (wrong) {
      return wrong;
    }
    // Of this moment: somebody can have typed while the storage was asked.
    const unsaved = this.unsaved[id];
    this.keep(id, null);
    this.left.set(id, { versionId: null });
    if (stored) {
      this.around.drop(id);
    } else {
      this.around.changed();
    }
    const undo = async (): Promise<{ type: 'back' } | NotStored> => {
      const script = stored && { ...stored, basedOn: null };
      const wrong = script && (await this.asks(id, (saving, around) => saving.bringBack(script, around)));
      if (wrong) {
        return wrong;
      }
      if (unsaved && !this.unsaved[id]) {
        this.keep(id, unsaved);
      }
      if (script) {
        this.around.put(script);
      } else {
        this.around.changed();
      }
      return { type: 'back' };
    };
    return { type: 'removed', undo: () => this.inTurn(id, null, undo) };
  }

  /** One question to the storage about a script, in words of `saving.ts`, which is loaded with the first one. */
  private async asks<T>(
    id: ScriptId,
    ask: (saving: typeof import('./saving.ts'), around: SavingAround) => Promise<T | NotStored>,
  ): Promise<T | NotStored> {
    const { signal } = this.end;
    const known = this.around.storedOf(id)?.versionId;
    let result: T | NotStored;
    try {
      const saving = await import('./saving.ts');
      // The trader can have signed out while it was loaded, or before the turn of this one.
      signal.throwIfAborted();
      result = await ask(saving, { ...this.around, signal });
    } catch (cause) {
      signal.throwIfAborted();
      this.around.report(because('saving could not be loaded', cause));
      return { type: 'failed', problem: { text: texts.noEditor } };
    }
    signal.throwIfAborted();
    if (isObject(result) && 'type' in result && result.type === 'newer') {
      // Whoever has another text of it can open it before the next list comes. One that came meanwhile can be newer than this answer.
      const isKnown = this.around.storedOf(id)?.versionId === known;
      if (result.script && this.unsaved[result.script.id] && isKnown) {
        this.around.put(result.script);
      }
      this.around.reload();
    }
    return result;
  }

  private async saveNow(id: ScriptId, text: UnsavedText, trial: Trial): Promise<SaveResult> {
    const stored = this.around.storedOf(id);
    this.seen.delete(id);
    const result = await this.asks<SaveResult>(id, (saving, around) =>
      saving.saveScript({ id, text, stored, trial }, around),
    );
    if (result.type !== 'saved') {
      return result;
    }
    const { script } = result;
    this.examples.delete(id); // what is stored counts now, and the text of the example is a change of it
    this.left.set(id, script);
    // What was typed meanwhile goes on from here.
    const now = this.unsaved[id];
    if (now) {
      this.keep(id, now.source === text.source ? null : { source: now.source, basedOn: script.versionId });
    }
    const listed = this.around.storedOf(id)?.versionId;
    const isGone = listed === undefined && this.seen.has(id);
    this.around.put(script);
    // A list has brought something else meanwhile, or that it was deleted. That can be newer than this answer.
    if (isGone || (listed !== stored?.versionId && listed !== script.versionId)) {
      this.around.reload();
    }
    return result;
  }

  private isStored(id: ScriptId, { source, basedOn }: UnsavedText): boolean {
    const stored = this.around.storedOf(id);
    return stored !== undefined && basedOn === stored.versionId && source === stored.source;
  }

  private set(id: ScriptId, text: UnsavedText | null): void {
    this.keep(id, text);
    this.around.changed();
  }

  /** Gives the script that it is now. `isHere`: it has come before, and there was no room for it. */
  private arrive(id: ScriptId, text: UnsavedText, isHere: boolean): ScriptId {
    const here = this.unsaved[id];
    if (here && (isHere || here.source === text.source)) {
      this.kept.keep(id, here);
      return id;
    }
    // Of two texts of one script the second one becomes a script of its own.
    const own = here ? this.newId() : id;
    this.arrived.add(own);
    this.keep(own, here ? { source: text.source, basedOn: null } : text);
    return own;
  }

  private newId(): ScriptId {
    return `script:${this.around.time().toString(36)}${newKey()}`;
  }

  private keep(id: ScriptId, text: UnsavedText | null): boolean {
    const { [id]: _, ...others } = this.unsaved;
    this.unsaved = Object.freeze(text ? { ...others, [id]: Object.freeze(text) } : others);
    return this.kept.keep(id, text && text.source !== this.examples.get(id) ? text : null);
  }
}
