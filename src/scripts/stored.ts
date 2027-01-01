import { INPUT_TYPES } from '../definition.ts';
import type { Plot } from '../indicators/define.ts';
import type { ShownText } from '../indicators/later.ts';
import { reasonOf } from '../reason-of.ts';
import { isObject } from '../tell-page.ts';
import { FORMATS, MOST_CODE } from './messages.ts';
import { MOST_SOURCE, texts } from './texts.ts';
import type { Program, ScriptId, StoredScript } from './types.ts';

/** Characters of a name, an author and a label. */
const MOST_SHOWN = 60;
/** Characters of what stands below the name in the menu. */
const MOST_ABOUT = 100;
/** Characters and parts of a definition, together. */
const MOST_DATA = 100_000;
const MOST_INPUTS = 64;
const MOST_PLOTS = 32;
const MOST_FILLS = 32;
/** Each one is painted dash by dash in every frame. */
const MOST_LEVELS = 32;

/** The kinds of plots that this release knows. A record, so that one more in the types has to be here too. */
const PLOTS: Record<Plot['type'], true> = { line: true, points: true, columns: true, mark: true };

/** `unfinished`: why this page cannot run it, for the trader. */
export interface Checked {
  readonly script: StoredScript;
  readonly unfinished: ShownText | null;
}

export interface CheckedList {
  readonly problem: ShownText | undefined;
  /** null: the storage has refused the whole list, and `problem` is its reason. */
  readonly checked: readonly Checked[] | null;
  /** What is wrong with the scripts that are left out, for the developer. */
  readonly flaws: readonly string[];
}

/** Its message has the name of the member. */
function need(fits: boolean, member: string, what: string): asserts fits {
  if (!fits) {
    throw new TypeError(`"${member}" has to ${what}`);
  }
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

const isSource = (value: unknown): value is string | null => isTextOrNull(value) && (value?.length ?? 0) <= MOST_SOURCE;

/** Not in the middle of an emoji, and without the signs that turn the letters after them around, also those of the word "script". */
export const cut = (text: string, most = MOST_SHOWN) =>
  text
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '')
    .slice(0, most)
    .replace(/[\ud800-\udbff]$/, '');

/** Objects by name. PHP writes one that is empty, or whose names are 0, 1, 2, as a list. */
const BY_NAME = ['inputs', 'plots', 'labels'];

/**
 * A copy of plain data, as JSON has it, frozen in each part and with short labels. An input can have the name "label" too. A database can
 * give one object that stands in many places. Written out it can be larger than any memory, so it is counted while it is copied.
 */
function copyOf(data: object) {
  let left = MOST_DATA;
  const count = (size: number) => {
    left -= size;
    if (left < 0) {
      throw new RangeError('it is too large');
    }
  };
  const copy = (value: unknown, key?: string): unknown => {
    count(typeof value === 'string' ? value.length : 1);
    if (key === 'label' && isText(value)) {
      return cut(value);
    }
    if (Array.isArray(value) && !BY_NAME.includes(key!)) {
      count(value.length);
      return Object.freeze(Array.from(value, (each) => copy(each) ?? null));
    }
    if (isObject(value)) {
      const entries = Object.entries(value).map(
        ([name, each]) => (count(name.length), [name, copy(each, key === 'labels' ? 'label' : name)] as const),
      );
      return Object.freeze(Object.fromEntries(entries.filter(([, each]) => each !== undefined)));
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    return value === null || typeof value === 'string' || typeof value === 'boolean' ? value : undefined;
  };
  return copy(data) as Record<string, any>;
}

/** One without a kind is broken, and no page will know it. The list of the indicators refuses it. */
const hasNewerKind = (each: object, known: object) =>
  Object.values(each).some((one) => typeof one?.type === 'string' && !Object.hasOwn(known, one.type));

const knownOf = ({
  description,
  inputs,
  pane,
  range,
  levels,
  decimals,
  plots,
  fills,
  history,
}: { readonly [Name in keyof Program['definition']]?: unknown }) => ({
  description,
  inputs,
  pane,
  range,
  levels,
  decimals,
  plots,
  fills,
  history,
});

/** Throws for what cannot be one. `unfinished`: this page cannot run it. */
export function checkedProgram(value: unknown): { program: Program | null; unfinished: ShownText | null } {
  if (value === null) {
    return { program: null, unfinished: { text: texts.hasError } };
  }
  need(isObject(value), 'program', 'be an object or null');
  const { format, version, code } = value as Record<keyof Program, unknown>;
  need(Number.isInteger(format), 'program.format', 'be a whole number');
  // Nothing is known of one of another format, so its definition is not read.
  if (!FORMATS.includes(format as number)) {
    return { program: null, unfinished: { text: texts.newerPage } };
  }
  need(isCount(version), 'program.version', 'be a whole number from 1 on');
  need(
    typeof code === 'string' && code.length <= MOST_CODE,
    'program.code',
    `be a text of at most ${MOST_CODE} characters`,
  );
  const given = (value as Record<keyof Program, unknown>).definition;
  need(isObject(given), 'program.definition', 'be an object');
  // By name: `id` or `credit` in it would let it look like another one.
  const { description: about, inputs, pane, range, levels, decimals, plots, fills, history } = copyOf(knownOf(given));
  need(isObject(inputs), 'inputs', 'be an object');
  need(isObject(plots), 'plots', 'be an object');
  const description = isText(about) ? cut(about, MOST_ABOUT) : about;
  const definition = Object.freeze({ description, inputs, pane, range, levels, decimals, plots, fills, history });
  const program = Object.freeze({ format, version, code, definition }) as Program;
  if (hasNewerKind(inputs, INPUT_TYPES) || hasNewerKind(plots, PLOTS)) {
    return { program, unfinished: { text: texts.newerPage } };
  }
  need(Object.keys(inputs).length <= MOST_INPUTS, 'inputs', `have at most ${MOST_INPUTS}`);
  need(Object.keys(plots).length <= MOST_PLOTS, 'plots', `have at most ${MOST_PLOTS}`);
  need((levels?.length ?? 0) <= MOST_LEVELS, 'levels', `have at most ${MOST_LEVELS}`);
  need((fills?.length ?? 0) <= MOST_FILLS, 'fills', `have at most ${MOST_FILLS}`);
  return { program, unfinished: null };
}

/**
 * A frozen copy with what we know of it, or why it cannot be used, for the developer. Reads each member once. `unfinished`: why
 * this page cannot run it, for the trader. Then its definition is not looked at any further. `id` of a flaw is what stood there.
 */
export function checkedScript(value: unknown): Checked | { readonly flaw: string; readonly id?: unknown } {
  if (!isObject(value)) {
    return { flaw: 'a script has to be an object' };
  }
  let id: unknown;
  let which = 'a script';
  try {
    id = (value as StoredScript).id;
    const {
      version,
      versionId,
      basedOn,
      name: shown,
      author: given,
      source,
      program,
      runningSource,
    } = value as Record<keyof StoredScript, unknown>;
    const name = isText(shown) ? cut(shown) : shown;
    if (isText(id) && isText(versionId)) {
      which = `"${id}" (${versionId})`;
    }
    need(isText(id) && id.startsWith('script:'), 'id', 'begin with "script:"');
    need(isCount(version), 'version', 'be a whole number from 1 on');
    need(isText(versionId), 'versionId', 'be a text');
    need(isTextOrNull(basedOn), 'basedOn', 'be a text or null');
    need(isText(name), 'name', 'be a text');
    // JSON has null for what is not there.
    const author = given ?? undefined;
    need(author === undefined || isText(author), 'author', 'be a text');
    need(isSource(source), 'source', `be null or a text of at most ${MOST_SOURCE} characters`);
    need(isSource(runningSource ?? null), 'runningSource', `be a text of at most ${MOST_SOURCE} characters`);
    const { unfinished, ...checked } = checkedProgram(program);
    const running = typeof runningSource === 'string' && { runningSource };
    const script = {
      id: id as ScriptId,
      version,
      versionId,
      basedOn,
      name,
      author: author && cut(author),
      source,
      ...checked,
      ...running,
    };
    return { script: Object.freeze(script), unfinished };
  } catch (cause) {
    return { flaw: `${which}: ${reasonOf(cause)}`, id };
  }
}

function checkedScripts(scripts: readonly unknown[]): { checked: Checked[]; flaws: string[] } {
  const flaws: string[] = [];
  const usable: Checked[] = [];
  /** How often an id is there, also with a flaw. */
  const times = new Map<unknown, number>();
  for (const each of scripts) {
    const found = checkedScript(each);
    const id = 'flaw' in found ? found.id : found.script.id;
    times.set(id, (times.get(id) ?? 0) + 1);
    if ('flaw' in found) {
      flaws.push(found.flaw);
    } else {
      usable.push(found);
    }
  }
  const checked = usable.filter(({ script: { id, versionId } }) => {
    if (times.get(id) === 1) {
      return true;
    }
    // Nobody knows which one is the right one, so none of them draws a line.
    flaws.push(`"${id}" (${versionId}): its id is there twice`);
    return false;
  });
  return { checked, flaws };
}

/** What `load` gave. Throws for what is no list. */
export function checkedList(answer: unknown): CheckedList {
  if (Array.isArray(answer)) {
    const list = checkedScripts(answer);
    return { ...list, problem: list.flaws.length ? { text: texts.unreadable } : undefined };
  }
  const { refused, scripts } = Object(answer) as Record<string, unknown>;
  const { text, values } = isObject(refused) ? copyOf(refused) : {};
  if (!isText(text) || !Array.isArray(scripts ?? [])) {
    throw new TypeError('it gave no list of scripts');
  }
  // The indicators refuse a whole state for one text that they cannot show, with every script in it.
  const shown = (value: unknown) => typeof value === 'string' || typeof value === 'number';
  const problem = {
    text,
    values: isObject(values)
      ? Object.fromEntries(Object.entries(values).filter(([, value]) => shown(value)))
      : undefined,
  };
  return scripts ? { ...checkedScripts(scripts as unknown[]), problem } : { checked: null, flaws: [], problem };
}
