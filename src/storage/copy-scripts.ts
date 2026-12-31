import type { Clock } from '../clock.ts';
import type { ScriptId, ScriptStorage, StoreAnswer, StoredScript, WaitingScripts } from '../scripts/types.ts';
import { isObject } from '../tell-page.ts';
import type { LocalScripts } from './scripts.ts';
import type { LocalTable } from './table.ts';
import { texts } from './texts.ts';

/** Milliseconds for one script, as `scripts()` gives a storage. */
const LIMIT = 60_000;
/** Of the row of a script that the list of the server had once. */
const COPIED = 'copied';

export interface Copying {
  readonly here: Pick<LocalScripts, 'storage'>;
  /** Of the same trader as `here`. */
  readonly table: LocalTable;
  readonly there: ScriptStorage;
  readonly clock: Clock;
}

/**
 * The storage `there`, to which the scripts of this browser are copied. Nothing there is written over: each one goes there as one that must
 * not exist yet. Until the list of the server has it, it is in the list from here.
 */
export function copying({ here, table, there, clock }: Copying): ScriptStorage {
  let waiting = new Map<ScriptId, StoredScript>();
  let problem: WaitingScripts['problem'] = null;
  const turns = new Map<ScriptId, Promise<StoreAnswer>>();
  let changed: (() => void) | undefined;
  /** The list is asked for because of our own news, and that begins no other round. */
  let isOwnNews = false;

  /** What is here and was never in a list of the server. One that was there and is not any more has been deleted. */
  const notThere = async (isThere: (id: ScriptId) => boolean) => {
    // A browser that lets nobody store anything has nothing to bring either.
    const list = await here.storage.load(new AbortController().signal);
    if (!Array.isArray(list)) {
      return [];
    }
    return table
      .change(async (rows) => {
        const copied = new Set((await rows.keys(COPIED)).map((key) => key[1]));
        for (const { id } of list as StoredScript[]) {
          if (isThere(id) && !copied.has(id)) {
            rows.put([COPIED, id], true);
          }
        }
        return (list as StoredScript[]).filter(({ id }) => !isThere(id) && !copied.has(id));
      })
      .catch(() => []);
  };

  const send = async (script: StoredScript): Promise<StoreAnswer> => {
    let stop = () => {};
    const silent = new Promise<StoreAnswer>(
      (answer) => (stop = clock.after(LIMIT, () => answer({ refused: { text: texts.silent } }))),
    );
    // Nobody but the trader has seen it, so a function that throws is told of with the first save.
    const answer = await Promise.race([Promise.resolve().then(() => there.save({ ...script, basedOn: null })), silent])
      .catch((): StoreAnswer => ({ refused: { text: texts.silent } }))
      .finally(() => stop());
    if (answer !== 'done' && !isObject(answer)) {
      return { refused: { text: texts.silent } };
    }
    // Another tab was faster, or an answer was lost.
    if (answer !== 'done' && !('newer' in answer && answer.newer)) {
      return answer;
    }
    waiting.delete(script.id);
    return answer === 'done' || ('newer' in answer && answer.newer!.versionId === script.versionId) ? 'done' : answer;
  };
  const copy = (script: StoredScript): Promise<StoreAnswer> => {
    const turn = turns.get(script.id) ?? send(script).finally(() => turns.delete(script.id));
    turns.set(script.id, turn);
    return turn;
  };
  const copyAll = async (signal: AbortSignal) => {
    let refused: WaitingScripts['problem'] = null;
    for (const script of [...waiting.values()]) {
      // Deleted meanwhile, or it went there with a save.
      if (!waiting.has(script.id)) {
        continue;
      }
      const answer = await copy(script);
      // Another list was asked for, or somebody else has signed in.
      if (signal.aborted) {
        return;
      }
      if (answer !== 'done' && 'refused' in answer) {
        refused ??= answer.refused;
      }
    }
    problem = refused;
    isOwnNews = true;
    changed?.();
    isOwnNews = false;
  };

  return {
    async load(signal) {
      const isQuiet = isOwnNews;
      const list = await there.load(signal);
      // Nobody knows what is missing in the part of a list.
      if (!Array.isArray(list)) {
        return list;
      }
      const ids = new Set(list.map((each: unknown) => (Object(each) as Partial<StoredScript>).id));
      const own = await notThere((id) => ids.has(id));
      signal.throwIfAborted();
      waiting = new Map(own.map((script) => [script.id, script]));
      if (!own.length) {
        problem = null;
      } else if (!isQuiet) {
        void copyAll(signal);
      }
      return [...(list as StoredScript[]), ...own];
    },
    async save(script) {
      const first = waiting.get(script.id);
      // As it was here, so that its text is not missing among the versions.
      const answer = first ? await copy(first) : 'done';
      return answer === 'done' ? there.save(script) : answer;
    },
    ...(there.remove && {
      async remove(id: ScriptId, versionId: string) {
        await turns.get(id);
        if (waiting.has(id)) {
          const answer = await here.storage.remove(id, versionId);
          if (answer === 'done') {
            waiting.delete(id);
          }
          return answer;
        }
        const answer = await there.remove!(id, versionId);
        const isGone = answer === 'done' || ('newer' in answer && answer.newer === null);
        if (isGone) {
          const list = await here.storage.load(new AbortController().signal);
          const own = Array.isArray(list) ? (list as StoredScript[]).find((each) => each.id === id) : undefined;
          if (own) {
            await here.storage.remove(id, own.versionId);
          }
        }
        return answer;
      },
    }),
    ...(there.earlier && {
      async earlier(id: ScriptId, signal: AbortSignal) {
        const theirs = waiting.has(id) ? [] : await there.earlier!(id, signal);
        if (!Array.isArray(theirs)) {
          return theirs;
        }
        const oldest = Math.min(...theirs.map(({ version }) => version));
        const own = await here.storage.earlier(id, signal).catch(() => []);
        return [...theirs, ...own.filter(({ version }) => version < oldest)];
      },
    }),
    watch(listener) {
      changed = listener;
      const end = there.watch?.(listener);
      return () => {
        changed = undefined;
        end?.();
      };
    },
    waiting: () => ({ ids: [...waiting.keys()], problem }),
  };
}
