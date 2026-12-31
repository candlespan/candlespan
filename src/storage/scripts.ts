import type {
  EarlierText,
  InTheBrowser,
  ScriptStorage,
  StoreAnswer,
  StoredScript,
  UnsavedText,
  Unsent,
} from '../scripts/types.ts';
import { textToDrop } from './earlier.ts';
import { refusalOf } from './refusal.ts';
import { tableOf, type LocalRows, type LocalTable, type RowKey } from './table.ts';
import { unsentIn } from './unsent.ts';
import { keysOf, ofWindow, type BrowserStorage } from './user.ts';

/** Spread it into the options of `scripts()`. */
export interface LocalScripts {
  readonly storage: Required<Omit<ScriptStorage, 'waiting'>>;
  readonly unsent: Unsent<UnsavedText>;
  readonly crashNote: NonNullable<InTheBrowser['crashNote']>;
}

const KIND = 'script';
/** So a sign out that deletes the database takes them too. */
const EARLIER = 'earlier';

export function scriptsIn(
  user: string,
  table: LocalTable = tableOf(user),
  browser: BrowserStorage = ofWindow,
  now = Date.now,
): LocalScripts {
  const note = `${keysOf(user)}crash`;
  /** Only over the version that the page has seen, in one step. */
  const write = async (
    id: string,
    before: string | null,
    change: (rows: LocalRows, key: RowKey) => Promise<void>,
  ): Promise<StoreAnswer> => {
    const key: RowKey = [KIND, id];
    try {
      const answer = await table.change(async (rows): Promise<StoreAnswer> => {
        const there = ((await rows.get(key)) ?? null) as StoredScript | null;
        if ((there?.versionId ?? null) !== before) {
          return { newer: there };
        }
        await change(rows, key);
        return 'done';
      });
      if (answer === 'done') {
        table.tell(KIND);
      }
      return answer;
    } catch (cause) {
      return refusalOf(cause);
    }
  };
  const keyOf = (id: string, version: number): RowKey => [EARLIER, id, String(version).padStart(9, '0')];
  /** In the step that saves the script, so there is no version without its text. */
  const keepText = async (rows: LocalRows, { id, version, source }: StoredScript) => {
    const texts = (await rows.all(EARLIER, id)) as EarlierText[];
    if (source === null || texts.at(-1)?.source === source) {
      return;
    }
    const text = { version, at: now(), source };
    rows.put(keyOf(id, version), text);
    const drop = textToDrop([...texts, text]);
    if (drop) {
      rows.remove(keyOf(id, drop.version));
    }
  };
  /** Texts of scripts that were deleted before this one. Its own stay, for "Undo". */
  const forgetOthers = async (rows: LocalRows, id: string) => {
    const kept = new Set([id, ...(await rows.keys(KIND)).map((key) => key[1])]);
    for (const key of await rows.keys(EARLIER)) {
      if (!kept.has(key[1])) {
        rows.remove(key);
      }
    }
  };
  return {
    storage: {
      onlyHere: true,
      load: () => table.change((rows) => rows.all(KIND) as Promise<StoredScript[]>).catch(refusalOf),
      save: (script) =>
        write(script.id, script.basedOn, async (rows, key) => {
          await keepText(rows, script);
          rows.put(key, script);
        }),
      remove: (id, versionId) =>
        write(id, versionId, async (rows, key) => {
          await forgetOthers(rows, id);
          rows.remove(key);
        }),
      earlier: (id) => table.change((rows) => rows.all(EARLIER, id) as Promise<EarlierText[]>),
      watch: (changed) => table.hear(KIND, changed),
    },
    unsent: unsentIn(user, browser.local),
    // Of this tab: another one would read it as a crash of its own.
    crashNote: {
      read: () => browser.session().getItem(note),
      write: (text) => (text === null ? browser.session().removeItem(note) : browser.session().setItem(note, text)),
    },
  };
}
