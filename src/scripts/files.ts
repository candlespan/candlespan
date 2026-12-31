import type { ShownText } from '../indicators/later.ts';
import { isObject } from '../tell-page.ts';
import { nameIn } from './name-in.ts';
import { MOST_SOURCE, texts } from './texts.ts';
import type { ScriptId, Scripts, StoredScript } from './types.ts';

export type { ShownText } from '../indicators/later.ts';
export type { ScriptId, Scripts } from './types.ts';

/** A file, as text. An app that cannot download takes it and shares it, or reads one and gives it. */
export interface ScriptFile {
  readonly name: string;
  readonly text: string;
}

/** The text of 'scripts.json'. Unknown fields are ignored, a program too, and a higher `version` is refused. */
export interface ScriptsJson {
  readonly type: 'candlespan scripts';
  readonly version: 1;
  readonly scripts: readonly {
    /** For people who open the file. We read it from the source. */
    readonly name: string;
    /** The newest. */
    readonly source: string;
    /** The one that is saved, if `source` is not. */
    readonly saved?: string | undefined;
    /** The last one that worked, if neither of them does. */
    readonly worked?: string | undefined;
  }[];
}

export interface FoundScripts {
  readonly scripts: readonly {
    readonly name: string;
    readonly source: string;
    readonly is?: 'saved' | 'worked' | undefined;
  }[];
  /** What cannot be imported, and why. */
  readonly left: readonly { readonly name: string; readonly problem: ShownText }[];
}

/** Of one file: bytes, and scripts. */
const MOST_TEXT = 20_000_000;
const MOST_SCRIPTS = 10_000;

const nameOfFile = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'script';

/**
 * One script as 'trend.ts' with its plain source, the newest one, also if it is not saved. Without an id all of the trader's own as
 * 'scripts.json', or as several files where one would be too large to be read again. Never a program. Throws while the list is not there:
 * a file with half of the scripts would look like a copy of all.
 */
export function exportScripts({ state }: Pick<Scripts, 'state'>, id?: ScriptId): readonly ScriptFile[] {
  const { status, problem, scripts, unsaved } = state;
  const ofOne = (id: ScriptId, stored?: StoredScript) => {
    const saved = stored?.source ?? undefined;
    const source = unsaved[id]?.source ?? saved;
    if (source === undefined) {
      return [];
    }
    return [
      {
        name: nameIn(source),
        source,
        ...(saved !== source && { saved }),
        ...(stored?.runningSource !== undefined && { worked: stored.runningSource }),
      },
    ];
  };
  if (id !== undefined) {
    const [one] = ofOne(
      id,
      scripts.find((each) => each.id === id && each.author === undefined),
    );
    if (!one) {
      throw new RangeError(`exportScripts: there is no text of "${id}"`);
    }
    return [{ name: `${nameOfFile(one.name)}.ts`, text: one.source }];
  }
  if (status !== 'ready' || problem) {
    throw new Error('exportScripts: the list of scripts is not there');
  }
  const own = scripts.filter(({ author }) => author === undefined);
  const never = (Object.keys(unsaved) as ScriptId[]).filter((id) => !scripts.some((each) => each.id === id));
  const all = [...own.flatMap((each) => ofOne(each.id, each)), ...never.flatMap((id) => ofOne(id))];
  const files: ScriptsJson['scripts'][number][][] = [[]];
  const utf8 = new TextEncoder();
  let size = 0;
  for (const each of all) {
    const own = utf8.encode(JSON.stringify(each)).length + 1;
    if (size + own > MOST_TEXT - 100 || files.at(-1)!.length === MOST_SCRIPTS) {
      files.push([]);
      size = 0;
    }
    size += own;
    files.at(-1)!.push(each);
  }
  return files.map((scripts, i) => ({
    name: i ? `scripts-${i + 1}.json` : 'scripts.json',
    text: JSON.stringify({ type: 'candlespan scripts', version: 1, scripts } satisfies ScriptsJson),
  }));
}

/**
 * Reads a .ts or a .json. It runs nothing and stores nothing: `create` and `save` of the scripts do. A program, an id and an author in the
 * file are ignored. Look at `File.size` before you read a file as text.
 */
export function readScripts({ name, text }: ScriptFile): FoundScripts {
  const none = (problem: ShownText): FoundScripts => ({ scripts: [], left: [{ name, problem }] });
  const scripts: FoundScripts['scripts'][number][] = [];
  const left: FoundScripts['left'][number][] = [];
  const take = (given: unknown, called: unknown, is?: 'saved' | 'worked') => {
    const name = String(called).slice(0, 60);
    if (typeof given !== 'string' || !given.trim()) {
      left.push({ name, problem: { text: texts.unreadable } });
    } else if (given.length > MOST_SOURCE) {
      left.push({ name, problem: { text: texts.tooLarge, values: { size: '200 kB' } } });
    } else {
      scripts.push({ name: nameIn(given), source: given, ...(is && { is }) });
    }
  };
  if (text.length > MOST_TEXT) {
    return none({ text: texts.tooLarge, values: { size: '20 MB' } });
  }
  if (!/\.json$/i.test(name)) {
    if (!text.trim()) {
      return none({ text: texts.noScripts });
    }
    take(text.replace(/^\ufeff/, '').replaceAll('\r\n', '\n'), name);
    return { scripts, left };
  }
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return none({ text: texts.noScripts });
  }
  const { type, version, scripts: list } = Object(file) as Record<string, unknown>;
  if (type !== 'candlespan scripts' || !Array.isArray(list) || !list.length) {
    return none({ text: texts.noScripts });
  }
  if (version !== 1) {
    return none({ text: texts.newerPage });
  }
  if (list.length > MOST_SCRIPTS) {
    return none({ text: texts.tooMany, values: { count: MOST_SCRIPTS } });
  }
  list.forEach((each: unknown, i) => {
    const { name = i + 1, source, saved, worked } = (isObject(each) ? each : {}) as Record<string, unknown>;
    take(source, name);
    if (saved !== undefined) {
      take(saved, name, 'saved');
    }
    if (worked !== undefined) {
      take(worked, name, 'worked');
    }
  });
  return { scripts, left };
}
