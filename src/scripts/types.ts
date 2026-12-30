import type { IndicatorDefinition } from '../indicators/define.ts';
import type { About } from '../indicators/define.ts';
import type { LaterAnswer, LaterRequest, ShownText } from '../indicators/later.ts';
import type { IndicatorSource, PartsInChart, SourceState } from '../indicators/source.ts';
import type { Owner } from '../module-types.ts';
import type { ChartError, Interval } from '../types.ts';

/** Made by us: the time, then random letters, so that ids sort by age. Never changes. */
export type ScriptId = `script:${string}`;

/** What you store, as JSON. Its size is about three times its source. A server never has to look inside, except for `id`, `versionId` and `basedOn`. */
export interface StoredScript {
  readonly id: ScriptId;
  /** For the trader: one more with every save. Never compared, because two devices can both make a version 4. */
  readonly version: number;
  /** Random, made by the page for every save, so no two texts have the same one. "Undo" of a delete brings back the very same version. */
  readonly versionId: string;
  /** `versionId` of the one that it takes the place of. null: there must be none. This is what a storage compares. */
  readonly basedOn: string | null;
  /** As in the source when it last worked. */
  readonly name: string;
  /** Who wrote it, if it is not the trader. Then it stands under a heading of its own, and can be looked at and copied, not changed. */
  readonly author?: string | undefined;
  /**
   * The text that the trader wrote, always next to the program. Every change begins with it. null, only with an `author`: not shown to the
   * trader. In the browser that hides nothing, `code` is on their machine.
   */
  readonly source: string | null;
  /** Made from `source`, or from the last version of it that worked. null: none has worked yet. */
  readonly program: Program | null;
  /** The text of `program`, only if `source` is a newer one that does not work. So nobody loses the last one that did. */
  readonly runningSource?: string | undefined;
}

export interface Program {
  /** Of `code` and `definition`, and the numbers of the library. An old one runs for ever. */
  readonly format: 1;
  /** Of the source that it was made from. */
  readonly version: number;
  /**
   * JavaScript, as untrusted as the source. In a browser it runs only where `source` is null: else the sandbox makes the code of the text
   * that the trader can read, so nobody can hide another one behind it. A server that runs scripts does the same.
   */
  readonly code: string;
  readonly definition: Omit<IndicatorDefinition, 'id' | 'name'> & { readonly history?: 'all' | undefined };
}

/**
 * The list, or why it did not arrive: the trader reads the text. `scripts` is the part that did. A script that is not in that part says
 * "not loaded" in its row, and never that it is gone.
 */
export type ScriptList =
  | readonly StoredScript[]
  | { readonly refused: ShownText; readonly scripts?: readonly StoredScript[] | undefined };

/** One place for scripts. Its functions belong together, so `scripts()` takes them as one option, `storage`. */
export interface ReadStorage {
  /** All scripts that this trader can use: their own, and yours with an `author`. */
  load(signal: AbortSignal): Promise<ScriptList>;
  /** Calls `changed` when another tab or device has saved or deleted one, for example from your socket. The list is loaded again then. Returns the end of it. */
  watch?: ((changed: () => void) => () => void) | undefined;
}

/** Where a trader can write too. `save` may take 60 s. No answer, any other answer and a throw: not saved. */
export interface ScriptStorage extends ReadStorage {
  /** True: they are nowhere but in this browser, and the editor says so. The storage of `localScripts` has it. */
  onlyHere?: boolean | undefined;
  /** Those that are nowhere but in this browser yet, although the others are not, as with `copyScripts`. Asked each time the list is another one. */
  waiting?: (() => WaitingScripts) | undefined;
  /**
   * Stores it if this trader may write it, and what is there now has the `versionId` that `script.basedOn` names, or nothing is there
   * and `basedOn` is null. Comparing and writing have to be one step.
   */
  save(script: StoredScript): Promise<StoreAnswer>;
  /** Deletes it if this is the version there. Already gone: 'done'. "Undo" stores it again. Without this function no script can be deleted. */
  remove?: ((id: ScriptId, versionId: string) => Promise<StoreAnswer>) | undefined;
  /** Texts that were saved, for "Earlier versions". How many is up to you. Without this function that button is not there. */
  earlier?: ((id: ScriptId, signal: AbortSignal) => Promise<readonly EarlierText[]>) | undefined;
}

export interface WaitingScripts {
  readonly ids: readonly ScriptId[];
  /** Why the last try did not work. */
  readonly problem: ShownText | null;
}

/** One text of a script as it was saved. */
export interface EarlierText {
  readonly version: number;
  /** When, in Unix milliseconds. */
  readonly at: number;
  readonly source: string;
}

/**
 * 'done', or what is stored if that is another version than the one that was changed. null: nothing is there, it was deleted. Only for
 * the owner: `newer` has the whole text. `refused`: the trader reads why, as 'Not saved. {text}'. Except for 'done' nothing was changed.
 */
export type StoreAnswer = 'done' | { readonly newer: StoredScript | null } | { readonly refused: ShownText };

interface ScriptsBase {
  /** Stops them at once, in every chart. */
  blocked?: readonly ScriptId[] | 'all' | undefined;
  limits?: ScriptLimits | undefined;
  /** As in LaterIndicator. Default 'price', where 'close' saves the battery of a phone. */
  runs?: 'close' | 'price' | undefined;
  /** The heading over the trader's own ones in the menu. Default 'My scripts'. */
  title?: string | undefined;
  /** Mistakes of traders, for your support. They are no errors of the page, and `onError` does not get them. */
  onScriptError?: ((error: ScriptError) => void) | undefined;
  /** What is wrong with the page: the sandbox does not start, a function of yours threw. Default: console.error. */
  onError?: ((error: ChartError) => void) | undefined;
}

/** Scripts run in the browser of the trader, in our sandbox. */
export interface InTheBrowser {
  /** Where you serve `sandbox.html` from our package. A newer file runs older pages too, so its address needs no version. */
  sandbox: string;
  /**
   * Remembers over a crash which scripts were on their first run, so that they do not end your app at every start. Synchronous,
   * and written a few times per script and never with a price. One place per page: sessionStorage, or a store of your app. In
   * localStorage a second tab would read the note of the first one.
   */
  crashNote?: { read(): string | null; write(note: string | null): void } | undefined;
}

/** Nobody can write or change a script. */
interface OnlyShown {
  storage: ReadStorage;
  unsent?: undefined;
}

/** A trader can write scripts, with our editor or with one of yours. */
export interface Writing {
  storage: ScriptStorage;
  /**
   * Keeps texts that are not saved when the page ends. It is written with every change while the trader types. null: such a text ends with
   * the page, and our editor says so and asks before the page closes. Without this option nobody can write.
   */
  unsent: Unsent<UnsavedText> | null;
}

/**
 * What is not saved yet, over the end of a page. The keys are made by us: each tab has entries of its own, one for each script, and the next page
 * takes over those of a tab that is gone. All of it is of one trader.
 */
export interface Unsent<Entry> {
  /** All entries, of all tabs. One that is no entry any more is reported and left alone. */
  read(): Readonly<Record<string, Entry>>;
  /** Writes this entry and no other. null removes it. Synchronous, because the page can end right after it. A throw: it is not kept. */
  write(key: string, entry: Entry | null): void;
}

export type ScriptsOptions = ScriptsBase & InTheBrowser & (OnlyShown | Writing);

export interface ScriptLimits {
  /** Milliseconds for one walk of a script over the bars in the sandbox. Our own work before it does not count. Default 1000. */
  run?: number | undefined;
  /** How far the value at the newest bar of a run may be behind, 0 to 1000. Default 1000. */
  lag?: number | undefined;
  /**
   * How many bars a script gets at most, the newest, and how many are loaded for one. From 5000 to 50000, the default. It gets up to a
   * fiftieth less, so that its first bar does not move with each new one.
   */
  bars?: number | undefined;
}

export interface ScriptError {
  readonly id: ScriptId;
  readonly version: number;
  readonly line: number | null;
  readonly text: string;
  readonly symbol: string;
  readonly interval: Interval;
}

export interface ScriptsState extends SourceState<ScriptId> {
  readonly scripts: readonly StoredScript[];
  readonly sandbox: 'not started' | 'starting' | 'ready' | 'unavailable';
  /** Texts that are not stored yet, by id. */
  readonly unsaved: Readonly<Record<ScriptId, UnsavedText>>;
  /** False: such a text ends with the page, because `unsent` is null or has thrown. An editor says it, and asks before the page closes. */
  readonly keepsUnsaved: boolean;
  /** As in the storage: an editor has to say it. */
  readonly onlyHere: boolean;
  /** What the storage says of those that wait for a server. null: none of them does. */
  readonly waiting: WaitingScripts | null;
  /** The storage has `remove`. */
  readonly canRemove: boolean;
  /** The storage has `earlier`. */
  readonly hasEarlier: boolean;
}

export interface UnsavedText {
  readonly source: string;
  /** `versionId` of what the trader began with, null for a new script. So a version from elsewhere is noticed. */
  readonly basedOn: string | null;
}

/** What a new version is tried with: the bars of the chart in front of the trader. */
export type Trial = About & Pick<LaterRequest, 'bars'>;

export interface ScriptProblem extends ShownText {
  readonly line: number | null;
  readonly column: number | null;
}

/** `NotStored`: the text is still in `unsaved`. */
export type SaveResult =
  /** With problems the text is stored, and the charts go on with `script.program`. */
  { readonly type: 'saved'; readonly script: StoredScript; readonly problems: readonly ScriptProblem[] } | NotStored;
export type NotStored =
  /** Somebody else has saved it, null: deleted it. */
  | { readonly type: 'newer'; readonly script: StoredScript | null }
  /** Your function threw, refused, or did not answer. */
  | { readonly type: 'failed'; readonly problem: ShownText };

export type RemoveResult =
  | {
      readonly type: 'removed';
      /** Brings it back under the same id, also into the rows, and its text that was not saved. */
      undo(): Promise<{ readonly type: 'back' } | NotStored>;
    }
  | NotStored;

/** What an editor calls. Ours does, and one of yours can. All of it throws without `unsent` in the options. */
export interface ScriptEditing {
  /**
   * A new script, only in `unsaved` until it is saved. Also for a copy of another one. `isExample`: it goes into `unsent` with its first
   * change, so that an example that was only looked at leaves nothing behind.
   */
  create(source: string, isExample?: boolean): ScriptId;
  /**
   * Keeps a text in `unsaved`. null: back to the stored one. `madeFrom`: `versionId` of what the field of your editor began with. Without it
   * that of now counts, and a version from elsewhere that your field does not show yet would be overwritten.
   */
  write(id: ScriptId, source: string | null, madeFrom?: string | null): void;
  /**
   * Tries the text of `unsaved` in the sandbox, with its default inputs, and stores it in any case. Once it is stored, the rows of this
   * page that show the script take the new version, if it works. It puts nothing on a chart. Saves of one script wait for each other.
   */
  save(id: ScriptId, trial: Trial): Promise<SaveResult>;
  /**
   * Deletes it, with its text that is not saved. Also one that was never saved. Rows of it say that it is gone. Rejects if the storage has
   * no `remove`. Waits for the saves of this script.
   */
  remove(id: ScriptId): Promise<RemoveResult>;
  /** Texts of it that were saved before the one of now, the newest first. Rejects if the storage has no `earlier`, or fails. */
  earlier(id: ScriptId, signal: AbortSignal): Promise<readonly EarlierText[]>;
}

/** Works without `this`. Every chart that gets the same one shares its scripts and its sandbox. */
export interface Scripts extends IndicatorSource<ScriptId>, ScriptEditing {
  /** Fits useSyncExternalStore. */
  readonly state: ScriptsState;
  inChart(chart: Owner): PartsInChart<ScriptId>;
  /** Throws for a wrong option. */
  update(options: Partial<ScriptsBase & Pick<InTheBrowser, 'crashNote'>>): void;
  /**
   * For a sign out, after the charts. It ends the sandbox and every request, or the next one who signs in could get the scripts of
   * this one. After it every other function throws.
   */
  destroy(): void;
}

/** What a run needs besides the bars. Plain data. Not public, like all below. */
export interface ScriptRequest extends LaterRequest {
  readonly id: ScriptId;
  /** `program.version` of the script in this row. */
  readonly version: number;
  /** Before it is saved: nobody knows its inputs yet. It runs with its own defaults, and the answer has its definition. */
  readonly isTrial?: boolean | undefined;
  /** The answer has the definition too. */
  readonly describe?: boolean | undefined;
  /** No older bars will come, because this page loads no more. */
  readonly last?: boolean | undefined;
  /** `warmup` of an earlier answer over the same first bar. Missing: it has to be measured. */
  readonly warmup?: number | undefined;
}

export type ScriptAnswer = LaterAnswer & {
  /** Of a problem: the line in the source, if the engine tells it. */
  readonly line?: number | null | undefined;
  readonly column?: number | undefined;
  /** Of a trial, or if it was asked for: JSON that the script has written. As untrusted as its code. */
  readonly definition?: string | undefined;
  /** Beside a definition: what was made of its source. */
  readonly code?: string | undefined;
};

/** What runs: the text that a trader can read, or the code of a script that shows none. */
export type ScriptText = { readonly source: string } | { readonly code: string };

/** Runs programs. Ours is a Worker in a sandboxed iframe, the test double answers when the test says so. */
export interface Runner {
  /** unknown: every answer is checked by the page. */
  run(request: ScriptRequest, text: ScriptText, signal: AbortSignal): Promise<unknown>;
  /** Another version has taken the place of this one. Without a version all of them stop: the script is blocked. */
  stop(id: ScriptId, version?: number): void;
}
