// What a save does. Loaded with the first one.
import type { Clock } from '../clock.ts';
import { newKey } from '../new-key.ts';
import { because, isObject } from '../tell-page.ts';
import { isShownText } from '../text.ts';
import { nameIn } from './name-in.ts';
import { programFrom } from './program-from.ts';
import { cut } from './stored.ts';
import { MOST_SOURCE, texts } from './texts.ts';
import type {
  NotStored,
  Program,
  Runner,
  SaveResult,
  ScriptId,
  ScriptProblem,
  StoredScript,
  StoreAnswer,
  Trial,
  UnsavedText,
  Writing,
} from './types.ts';

/** Milliseconds for the storage, as for its list. */
const LIMIT = 60_000;

export interface SavingAround extends Pick<Writing, 'storage'> {
  readonly runner: Runner;
  readonly clock: Clock;
  readonly isBlocked: (id: ScriptId) => boolean;
  readonly report: (error: unknown) => void;
  /** Aborts when the trader signs out: after that nothing is stored. */
  readonly signal: AbortSignal;
}

interface ToSave {
  readonly id: ScriptId;
  readonly text: UnsavedText;
  /** What `text` was made from, if nobody has saved it since. */
  readonly stored: StoredScript | undefined;
  readonly trial: Trial;
}

type Made = { readonly program: Program; readonly name: string } | { readonly problem: ScriptProblem };

const problem = (
  text: string,
  line: number | null = null,
  values?: ScriptProblem['values'],
  column: number | null = null,
): Made => ({
  problem: { text, values, line, column },
});
/** Compiles and tries it where every script runs, and nowhere else. What it says about itself is checked like a stored one. */
async function tried({ id, text: { source }, stored, trial }: ToSave, { runner, signal }: SavingAround): Promise<Made> {
  const version = (stored?.version ?? 0) + 1;
  const answer = await runner.run(
    { ...trial, inputs: {}, id, version, isTrial: true, pressed: true },
    { source },
    signal,
  );
  const { type, definition, code, problem: found, line, column } = Object(answer) as Record<string, unknown>;
  if (type === 'problem' && isObject(found)) {
    const { text, values } = found as { text: unknown; values?: ScriptProblem['values'] };
    const [atLine, atColumn] = [line, column].map((at) => (Number.isInteger(at) ? (at as number) : null));
    return problem(String(text), atLine, values, atColumn);
  }
  if (type !== 'values' || typeof definition !== 'string' || typeof code !== 'string') {
    return problem(texts.unreadable);
  }
  const made = programFrom(definition, { id, version, code });
  return 'flaw' in made ? problem(made.flaw.text, null, made.flaw.values) : made;
}

async function make(toSave: ToSave, around: SavingAround): Promise<Made> {
  const { id } = toSave;
  if (around.isBlocked(id)) {
    return problem(texts.blocked);
  }
  try {
    return await tried(toSave, around);
  } catch (cause) {
    around.signal.throwIfAborted();
    // While it ran.
    if (around.isBlocked(id)) {
      return problem(texts.blocked);
    }
    around.report(because('a script could not be tried', cause));
    return problem(texts.unavailable);
  }
}

/** Asks the storage for one thing. `what`: the name of its function. */
async function asks(
  what: string,
  ask: () => Promise<StoreAnswer>,
  { clock, report }: Pick<SavingAround, 'clock' | 'report'>,
): Promise<StoreAnswer> {
  const silent = { refused: { text: texts.noAnswer } };
  let endTime = () => {};
  const tooLate = new Promise<StoreAnswer>((answer) => {
    endTime = clock.after(LIMIT, () => answer(silent));
  });
  try {
    const answer: unknown = await Promise.race([ask(), tooLate]);
    if (answer === 'done') {
      return 'done';
    }
    if (isObject(answer) && ('newer' in answer || ('refused' in answer && isShownText(answer.refused)))) {
      return answer as StoreAnswer;
    }
    throw new TypeError('it answered neither "done" nor why not');
  } catch (cause) {
    report(because(`"${what}" failed`, cause));
    return silent;
  } finally {
    endTime();
  }
}

const notStored = (answer: Exclude<StoreAnswer, 'done'>): NotStored =>
  'newer' in answer ? { type: 'newer', script: answer.newer } : { type: 'failed', problem: answer.refused };

/** null: it is gone. */
export async function removeScript({ id, versionId }: StoredScript, around: SavingAround): Promise<NotStored | null> {
  const answer = await asks('remove', () => around.storage.remove!(id, versionId), around);
  return answer === 'done' || ('newer' in answer && answer.newer === null) ? null : notStored(answer);
}

/** Stores the very same version again, over nothing. null: it is there. */
export async function bringBack(script: StoredScript, around: SavingAround): Promise<NotStored | null> {
  const answer = await asks('save', () => around.storage.save(script), around);
  // An answer that was lost: it was there already.
  return answer === 'done' || ('newer' in answer && answer.newer?.versionId === script.versionId)
    ? null
    : notStored(answer);
}

/** Tries a text, and stores it whether it works or not. Then the program is that of the last version that did. */
export async function saveScript(toSave: ToSave, around: SavingAround): Promise<SaveResult> {
  const {
    id,
    text: { source },
    stored,
  } = toSave;
  // No list would take it, so a script that worked would be gone.
  if (source.length > MOST_SOURCE) {
    return { type: 'failed', problem: { text: texts.tooLarge, values: { size: '200 kB' } } };
  }
  // The list can have brought what an earlier press has stored.
  const basedOn = stored?.source === source ? stored.versionId : toSave.text.basedOn;
  if (stored && stored.versionId !== basedOn) {
    return { type: 'newer', script: stored };
  }
  const made = await make(toSave, around);
  around.signal.throwIfAborted();
  const works = 'program' in made;
  const script: StoredScript = {
    id,
    version: (stored?.version ?? 0) + 1,
    versionId: newKey(),
    basedOn,
    source,
    name: works ? made.name : (stored?.program && stored.name) || cut(nameIn(source)) || nameIn(''),
    program: works ? made.program : (stored?.program ?? null),
    ...(!works && stored?.program && { runningSource: stored.runningSource ?? stored.source ?? '' }),
  };
  const answer = await asks('save', () => around.storage.save(script), around);
  const saved = (kept: StoredScript): SaveResult => ({
    type: 'saved',
    script: kept,
    problems: works ? [] : [made.problem],
  });
  if (answer === 'done') {
    return saved(script);
  }
  // It arrived with an earlier press, whose answer was lost.
  if ('newer' in answer && answer.newer?.source === source) {
    return saved(answer.newer);
  }
  return notStored(answer);
}
