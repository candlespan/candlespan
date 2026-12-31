import type { PartsInChart } from '../../indicators/source.ts';
import type { InputDefinitions } from '../../definition.ts';
import type { FoundScripts } from '../files.ts';
import { nameIn, renamed } from '../name-in.ts';
import { runningText } from '../running-text.ts';
import type { NotStored, RemoveResult, SaveResult, ScriptId, Scripts, StoredScript, Trial } from '../types.ts';
import { Importing } from './importing.ts';
import type { Mark } from './messages.ts';
import { staysOf, type Stay } from './stays.ts';

export interface SessionAround {
  readonly scripts: Pick<Scripts, 'state' | 'create' | 'write' | 'save' | 'remove'>;
  /** The bars that the chart shows. null: none yet. */
  readonly trial: () => Trial | null;
  readonly inChart: () => PartsInChart<ScriptId>;
  /** A new script begins with the first one. */
  readonly examples: readonly string[];
  /** Something that is shown is another one now. */
  readonly changed: () => void;
  /** The field has to begin with another text. */
  readonly begins: () => void;
}

/** What came out of the last press, until the text changes. */
export type Outcome =
  | (SaveResult & { readonly stays?: readonly Stay[] | undefined })
  | { readonly type: 'saving' }
  | { readonly type: 'no bars' }
  | { readonly type: 'not deleted'; readonly why: NotStored };

/** The script that is open, without anything of a page. */
export class EditorSession {
  id: ScriptId | null = null;
  /** Another one for every text that the field begins with. */
  textId = 0;
  outcome: Outcome | null = null;
  /** Mistakes that were found without a run. */
  checked: readonly Mark[] = [];
  /** What the field has, as far as we know. */
  text = '';
  /** The text comes from a file, so perhaps from another person. */
  isForeign = false;
  /** The author of the script that this one is a copy of. */
  copiedFrom: string | null = null;
  /** A text that has made place for the version of somebody else, until the editor closes. */
  aside: { readonly id: ScriptId; readonly source: string; readonly basedOn: string | null } | null = null;
  /** The last script that was deleted here, until the editor closes. */
  deleted: {
    readonly id: ScriptId;
    readonly name: string;
    readonly undo: Extract<RemoveResult, { type: 'removed' }>['undo'];
  } | null = null;
  /** Goes just now, so that it is missing is no news. */
  private leaving: ScriptId | null = null;
  /** The example that a new script begins with, because there was no text to go on with. */
  private isFallback = false;
  /** The last import. */
  private importing: Importing | null = null;
  /** By `textId`: whose text it is, and the `versionId` of what it began with. Only the newest one of each script. */
  private readonly begun = new Map<number, { readonly id: ScriptId; readonly madeFrom: string | null }>();

  constructor(private readonly around: SessionAround) {}

  get stored(): StoredScript | undefined {
    return this.around.scripts.state.scripts.find(({ id }) => id === this.id);
  }

  get isUnsaved(): boolean {
    return this.id !== null && this.around.scripts.state.unsaved[this.id] !== undefined;
  }

  get name(): string {
    return nameIn(this.text);
  }

  /** Not if the name that a run has found is another one than we read. */
  get canRename(): boolean {
    const { stored, text } = this;
    const worked = stored?.program ? (stored.runningSource ?? stored.source) : null;
    return renamed(text, 'A') !== null && (worked === null || nameIn(worked) === stored!.name);
  }

  /** Without an id a new one, or the new one that is not saved yet: nobody could find that otherwise. */
  open(id?: ScriptId): void {
    if (id !== undefined && id === this.id) {
      return;
    }
    const script = this.around.scripts.state.scripts.find((each) => each.id === id);
    if (script?.author !== undefined) {
      // Its newest text can have an error, and the trader cannot go back in it.
      const shown = runningText(script);
      if (shown !== null) {
        this.openText(shown, false, script.author);
      }
      return;
    }
    this.leave();
    const next = id ?? this.waiting;
    this.begin(next ?? this.around.scripts.create(this.around.examples[0]!, true));
    this.isFallback = next === undefined;
  }

  /** A text from a file (`isForeign`), a script of the broker (`copiedFrom`), or an example: as a new script that is not saved, or the one that shows this text already. */
  openText(source: string, isForeign = false, copiedFrom: string | null = null): void {
    const { scripts } = this.around;
    const { scripts: all, unsaved } = scripts.state;
    const there = all.find((each) => each.source === source && each.author === undefined && !unsaved[each.id]);
    if (there) {
      return this.open(there.id);
    }
    this.leave();
    this.begin(scripts.create(source, this.isUntouched(source)), isForeign, copiedFrom);
  }

  /** Several scripts of a file. None of them is opened here. */
  import(found: FoundScripts): Importing {
    return (this.importing = new Importing(found, this.around));
  }

  close(): void {
    this.leave();
    this.deleted = this.aside = null;
  }

  /** What the trader has written nothing of, so it is no loss. */
  isUntouched(source: string): boolean {
    return (
      this.around.examples.includes(source) ||
      this.around.scripts.state.scripts.some((each) => each.author !== undefined && runningText(each) === source)
    );
  }

  /** The list or the texts that are not saved are other ones. Another tab can have saved this script. */
  refresh(): void {
    const { stored } = this;
    if (this.id === null || this.id === this.leaving) {
      return;
    }
    // Texts of a page that has ended arrive a moment after the list.
    if (this.isFallback && this.text === this.around.examples[0] && this.waiting) {
      return this.open();
    }
    if (this.isUnsaved && this.around.scripts.state.unsaved[this.id]!.source !== this.text) {
      return this.begin(this.id);
    }
    // Deleted somewhere else. The text is still here, and the next save says what has happened.
    if (!this.isUnsaved && !stored && this.around.scripts.state.status === 'ready') {
      this.around.scripts.write(this.id, this.text, this.begun.get(this.textId)?.madeFrom);
    }
    if (!this.isUnsaved && stored && stored.source !== null) {
      if (stored.source !== this.text) {
        return this.begin(this.id);
      }
      // Saved here, or the same text somewhere else.
      this.begun.set(this.textId, { id: this.id, madeFrom: stored.versionId });
    }
    this.around.changed();
  }

  /** `textId`: a text that comes late still belongs to its own script. One that another text has taken the place of is not kept. */
  write(textId: number, text: string): void {
    const begun = this.begun.get(textId);
    if (!begun) {
      return;
    }
    const { id, madeFrom } = begun;
    if (textId === this.textId) {
      if (text === this.text) {
        return;
      }
      this.text = text;
      if (this.outcome?.type !== 'saving') {
        this.outcome = null;
      }
    }
    this.around.scripts.write(id, text, madeFrom);
  }

  check(textId: number, marks: readonly Mark[]): void {
    if (textId !== this.textId) {
      return;
    }
    this.checked = marks;
    this.around.changed();
  }

  /** Tries the text, stores it, and puts it on the chart if it works. `textId`: of the press, which can come late too. */
  async save(textId = this.textId): Promise<void> {
    const { around } = this;
    const id = this.begun.get(textId)?.id;
    if (id === undefined || (id === this.id && this.outcome?.type === 'saving')) {
      return;
    }
    const { scripts, unsaved } = around.scripts.state;
    const stored = scripts.find((each) => each.id === id);
    const show = (outcome: Outcome) => {
      // Of another script by now.
      if (this.id !== id) {
        return;
      }
      this.outcome = outcome;
      around.changed();
    };
    if (!unsaved[id] && stored?.program && stored.runningSource === undefined) {
      around.inChart().add?.(id);
      return show({ type: 'saved', script: stored, problems: [] });
    }
    const trial = around.trial();
    if (!trial) {
      return show({ type: 'no bars' });
    }
    // Of the chart as it was at the press.
    const inChart = around.inChart();
    show({ type: 'saving' });
    const result = await around.scripts.save(id, trial);
    if (result.type !== 'saved' || result.problems.length) {
      return show(result);
    }
    const [before, now] = [stored?.program, result.script.program].map(
      (program) => program?.definition.inputs ?? {},
    ) as [InputDefinitions, InputDefinitions];
    const stays = staysOf(before, now, inChart.inputsOf?.(id) ?? []);
    inChart.add?.(id);
    show({ ...result, stays });
  }

  /** Somebody else has saved this script, and this text goes on as a new one. */
  keepAsCopy(): void {
    const { id, text, around } = this;
    if (id === null) {
      return;
    }
    const copy = around.scripts.create(text);
    this.begin(copy);
    around.scripts.write(id, null);
  }

  /** Somebody else has saved this script, and their version takes the place of this text. */
  openTheirs(): void {
    const { id, around } = this;
    const unsaved = id && around.scripts.state.unsaved[id];
    // It can be gone since then too. Then there is only the text of here.
    if (!unsaved || !this.stored) {
      return;
    }
    this.deleted = null;
    this.aside = { id, ...unsaved };
    this.outcome = null;
    around.scripts.write(id, null);
  }

  undoTheirs(): void {
    const { aside, around } = this;
    if (!aside) {
      return;
    }
    this.aside = null;
    const { id, source, basedOn } = aside;
    const isFree = !around.scripts.state.unsaved[id] && around.scripts.state.scripts.some((each) => each.id === id);
    // Never over what was typed since then.
    if (!isFree) {
      return this.openText(source);
    }
    around.scripts.write(id, source, basedOn);
    this.open(id);
  }

  /** Writes another name into the text, and saves it if it was saved before. False: not this name. */
  rename(name: string): boolean {
    const { id, text, isUnsaved, around } = this;
    const next = this.canRename ? renamed(text, name) : null;
    if (id === null || next === null) {
      return false;
    }
    if (next === text) {
      return true;
    }
    // First: with the change we are told that there is another text.
    this.text = next;
    around.scripts.write(id, next, this.begun.get(this.textId)?.madeFrom);
    this.begin(id);
    if (!isUnsaved) {
      void this.save();
    }
    return true;
  }

  /** An older text becomes the newest version. False: what was not saved could not be stored first, and the panel says why. */
  async restore(source: string): Promise<boolean> {
    const { id, around } = this;
    if (id === null) {
      return false;
    }
    // As a version of its own, so no press takes a text away.
    if (this.isUnsaved) {
      await this.save();
    }
    const { stored } = this;
    if (this.id !== id || !stored || this.isUnsaved) {
      return false;
    }
    this.text = source;
    around.scripts.write(id, source, stored.versionId);
    this.begin(id);
    void this.save();
    return true;
  }

  /** The text of the version that the charts still show, because the newest one has an error. */
  async goBack(): Promise<void> {
    const source = this.stored?.runningSource;
    if (source !== undefined) {
      await this.restore(source);
    }
  }

  /** The script goes at once, and what is not saved of it. `undo` brings both back. */
  async remove(): Promise<void> {
    const { id, name, around } = this;
    if (id === null || this.leaving !== null) {
      return;
    }
    this.leaving = id;
    const result = await around.scripts.remove(id).finally(() => (this.leaving = null));
    if (result.type !== 'removed') {
      // It stays, and another version can have come while it was leaving.
      this.refresh();
      if (this.id === id) {
        this.outcome = { type: 'not deleted', why: result };
      }
      return around.changed();
    }
    this.deleted = { id, name, undo: result.undo };
    this.aside = null;
    // A text that comes late does not bring it back.
    for (const [textId, begun] of this.begun) {
      if (begun.id === id) {
        this.begun.delete(textId);
      }
    }
    if (this.id !== id) {
      return around.changed();
    }
    this.id = null;
    this.open();
  }

  async undoRemove(): Promise<void> {
    const { deleted, around } = this;
    if (!deleted) {
      return;
    }
    this.deleted = null;
    const result = await deleted.undo();
    if (result.type === 'failed') {
      this.deleted = deleted;
      this.outcome = result;
      return around.changed();
    }
    const { scripts, unsaved } = around.scripts.state;
    if (unsaved[deleted.id] || scripts.some(({ id }) => id === deleted.id)) {
      this.open(deleted.id);
    }
  }

  /** A new script that is not saved, but for the one that is open, and one of a file that is stored just now. */
  private get waiting(): ScriptId | undefined {
    const { unsaved } = this.around.scripts.state;
    const now = this.importing?.now?.source;
    return (Object.keys(unsaved) as ScriptId[]).find(
      (each) => each !== this.id && unsaved[each]!.basedOn === null && unsaved[each]!.source !== now,
    );
  }

  private begin(id: ScriptId, isForeign = false, copiedFrom: string | null = null): void {
    const { unsaved } = this.around.scripts.state;
    this.id = id;
    this.isFallback = false;
    this.text = unsaved[id]?.source ?? this.stored?.source ?? '';
    this.isForeign = isForeign;
    this.copiedFrom = copiedFrom;
    this.outcome = null;
    this.checked = [];
    for (const [textId, begun] of this.begun) {
      if (begun.id === id) {
        this.begun.delete(textId);
      }
    }
    this.begun.set(++this.textId, {
      id,
      madeFrom: unsaved[id] ? unsaved[id].basedOn : (this.stored?.versionId ?? null),
    });
    this.around.begins();
    this.around.changed();
  }

  /** An example in which nothing was changed leaves nothing behind. */
  private leave(): void {
    const { id, text, stored, isUnsaved, around } = this;
    // First: it is told of the change, and this one is not open any more.
    this.id = null;
    if (id !== null && isUnsaved && !stored && this.isUntouched(text)) {
      around.scripts.write(id, null);
    }
  }
}
