import type { ShownText } from '../../indicators/later.ts';
import type { FoundScripts } from '../files.ts';
import type { ScriptId, Scripts, Trial } from '../types.ts';

/** After so many that could not be stored in a row the storage is full or away. */
const ENOUGH = 3;

export interface ImportingAround {
  readonly scripts: Pick<Scripts, 'state' | 'create' | 'write' | 'save' | 'remove'>;
  readonly trial: () => Trial | null;
  readonly changed: () => void;
}

export type Found = FoundScripts['scripts'][number];

/** Several scripts of a file, saved one after the other once the trader has pressed. None of them is put on a chart. */
export class Importing {
  /** What is not stored yet. */
  rest: readonly Found[];
  /** Letter by letter the same as one that is stored. */
  readonly there: readonly Found[];
  readonly left: FoundScripts['left'];
  /** Whose text is shown. */
  picked: Found | null;
  /** Until the last script on its way has its answer, also after `stop`: else a second start would store that one twice. */
  isRunning = false;
  /** On its way into the storage, also after `stop`. */
  now: Found | null = null;
  /** Why the rest is not stored, or why "Undo" could not delete it. */
  problem: ShownText | null = null;
  /** So many were changed after the import, so "Undo" has left them. */
  kept = 0;
  private isStopped = false;
  /** What "Undo" deletes. */
  private stored: readonly {
    readonly found: Found;
    readonly id: ScriptId;
    readonly versionId: string;
    readonly hasError: boolean;
  }[] = [];

  /** The id of the last try. Its answer can get lost after it was stored. */
  private readonly tried = new Map<Found, ScriptId>();

  constructor(
    { scripts, left }: FoundScripts,
    private readonly around: ImportingAround,
  ) {
    const own = new Set(around.scripts.state.scripts.map(({ source }) => source));
    // Older texts of a script are for a person with the file in hand.
    const newest = scripts.filter(({ is }) => !is);
    this.rest = newest.filter(({ source }) => !own.has(source));
    this.there = newest.filter(({ source }) => own.has(source));
    this.left = left;
    this.picked = this.rest[0] ?? this.there[0] ?? null;
  }

  get done(): number {
    return this.stored.length;
  }

  get withError(): number {
    return this.stored.filter(({ hasError }) => hasError).length;
  }

  has(id: ScriptId | null): boolean {
    return this.stored.some((each) => each.id === id);
  }

  pick(found: Found): void {
    this.picked = found;
    this.around.changed();
  }

  stop(): void {
    this.isStopped = true;
  }

  async start(): Promise<void> {
    const { scripts, trial, changed } = this.around;
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    this.isStopped = false;
    this.problem = null;
    this.kept = 0;
    const failed: Found[] = [];
    let inARow = 0;
    while (this.rest.length && !this.isStopped && inARow < ENOUGH) {
      changed();
      const [found, ...others] = this.rest as [Found, ...Found[]];
      const there = scripts.state.scripts.find(
        ({ id, source }) => id === this.tried.get(found) && source === found.source,
      );
      if (there) {
        this.rest = others;
        this.stored = [...this.stored, { found, id: there.id, versionId: there.versionId, hasError: !there.program }];
        continue;
      }
      const bars = trial();
      if (!bars) {
        this.problem = { text: 'The chart has no prices yet to try it with' };
        break;
      }
      this.now = found;
      // With the id of the last try: where no list has come since then, the storage says whether it has that one.
      let id = this.tried.get(found);
      if (id && !scripts.state.scripts.some((each) => each.id === id)) {
        scripts.write(id, found.source, null);
      } else {
        id = scripts.create(found.source);
      }
      this.tried.set(found, id);
      const result = await scripts.save(id, bars);
      this.rest = others;
      if (result.type === 'saved') {
        this.stored = [
          ...this.stored,
          { found, id, versionId: result.script.versionId, hasError: result.problems.length > 0 },
        ];
        inARow = 0;
        continue;
      }
      // It is in the file, and else each try would leave one more here.
      scripts.write(id, null);
      if (result.type === 'failed') {
        this.problem = result.problem;
      }
      failed.push(found);
      inARow++;
    }
    this.end([...failed, ...this.rest]);
  }

  /** Deletes all that it has stored, but for what was changed since then. The scripts wait for another press again. */
  async undo(): Promise<void> {
    const { scripts, changed } = this.around;
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    this.isStopped = false;
    this.problem = null;
    this.kept = 0;
    const back: Found[] = [];
    for (const each of this.stored) {
      if (this.isStopped) {
        break;
      }
      changed();
      const now = scripts.state.scripts.find(({ id }) => id === each.id);
      const isChanged =
        scripts.state.unsaved[each.id] !== undefined || (now !== undefined && now.versionId !== each.versionId);
      const result = !isChanged && now ? await scripts.remove(each.id) : null;
      if (result?.type === 'failed') {
        this.problem = result.problem;
        break;
      }
      if (isChanged || result?.type === 'newer') {
        this.kept++;
      } else {
        back.push(each.found);
      }
      this.stored = this.stored.filter((one) => one !== each);
    }
    this.end([...back, ...this.rest]);
  }

  private end(rest: readonly Found[]): void {
    this.now = null;
    this.rest = rest;
    this.picked = [...rest, ...this.there].find((each) => each === this.picked) ?? rest[0] ?? null;
    this.isRunning = false;
    this.around.changed();
  }
}
