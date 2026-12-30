import { DOTS } from '../../controls/icons.ts';
import type { MenuButtonContent } from '../../controls/menu-button.ts';
import type { ModuleChart } from '../../module-types.ts';
import { nameIn } from '../name-in.ts';
import { shownNames } from '../shown-names.ts';
import type { ScriptId, ScriptsState } from '../types.ts';
import type { EditorSession } from './session.ts';

/** Keys of items that are no script. */
export const NEW = '';
export const IMPORT = 'import';
export const EXPORT_ALL = 'export all';
export const RELOAD = 'reload';
/** With its place among the examples behind it. */
export const SAMPLE = 'sample ';
export type Action = 'rename' | 'export';

interface Own {
  readonly id: ScriptId;
  readonly name: string;
  readonly isUnsaved: boolean;
  readonly hasError: boolean;
  readonly isWaiting: boolean;
}

/** What the trader can change, the oldest first, and then what was never saved. */
export function ownScripts({
  scripts,
  unsaved,
  waiting,
}: Pick<ScriptsState, 'scripts' | 'unsaved' | 'waiting'>): Own[] {
  const own = scripts.filter(({ author }) => author === undefined);
  const nameOf = (id: ScriptId, name: string) => (unsaved[id] ? nameIn(unsaved[id].source) : name);
  const never = (Object.keys(unsaved) as ScriptId[]).filter((id) => !scripts.some((each) => each.id === id));
  const all = [
    ...own.map(({ id, name, program, runningSource }) => ({
      id,
      name: nameOf(id, name),
      isUnsaved: unsaved[id] !== undefined,
      hasError: !program || runningSource !== undefined,
      isWaiting: waiting?.ids.includes(id) ?? false,
    })),
    ...never.map((id) => ({
      id,
      name: nameIn(unsaved[id]!.source),
      isUnsaved: true,
      hasError: false,
      isWaiting: false,
    })),
  ];
  const names = shownNames(all);
  return all.map((each) => ({ ...each, name: names.get(each.id)! }));
}

/** The name at the top: a list of all own scripts. */
export function listOf(
  text: ModuleChart['text'],
  session: EditorSession,
  state: ScriptsState,
  examples: readonly string[],
): MenuButtonContent {
  const own = ownScripts(state);
  const { name } = own.find(({ id }) => id === session.id) ?? session;
  const caption = text(name);
  /** A press begins a copy, as with an example. */
  const ofOthers = state.scripts
    .flatMap(({ id, name, author, source }) => (author === undefined || source === null ? [] : [{ id, name, author }]))
    .sort((a, b) => a.author.localeCompare(b.author));
  return {
    name: text('My scripts'),
    caption,
    label: `${text('My scripts')}: ${caption}`,
    icon: '',
    items: [
      // Or it would look as if the scripts were gone.
      ...(state.status === 'failed' || state.problem
        ? [
            {
              key: RELOAD,
              label: text('Try again'),
              note: [
                text('Your scripts could not be loaded. Nothing was deleted'),
                ...(state.problem ? [text(state.problem.text, state.problem.values)] : []),
              ].join('. '),
            },
          ]
        : []),
      ...own.map(({ id, name, isUnsaved, hasError, isWaiting }) => ({
        key: id,
        label: text(name),
        choice: { is: 'one' as const, on: id === session.id },
        note: isUnsaved
          ? text('not saved')
          : hasError
            ? text('has an error')
            : isWaiting
              ? text('only in this browser yet')
              : undefined,
      })),
      { key: NEW, label: text('New script'), line: true },
      { key: IMPORT, label: text('Import') },
      // A file with a part of the scripts would look like a copy of all.
      {
        key: EXPORT_ALL,
        label: text('Export all'),
        off: state.status === 'ready' && !state.problem ? undefined : text('Not loaded. Try again'),
      },
      ...ofOthers.map(({ id, name, author }, i, all) => ({
        key: id,
        label: text(name),
        heading: author === all[i - 1]?.author ? undefined : text('From {author}', { author }),
      })),
      // "New script" has the first one.
      ...examples
        .map((source, i) => ({
          key: `${SAMPLE}${i}`,
          label: nameIn(source),
          heading: i === 1 ? text('Examples') : undefined,
        }))
        .slice(1),
    ],
  };
}

/** What else can be done with the script that is open. */
export function actionsOf(text: ModuleChart['text'], session: EditorSession): MenuButtonContent {
  const item = (key: Action, label: string, off?: string) => ({ key, label, off });
  return {
    name: text('This script'),
    caption: text('More'),
    icon: DOTS,
    items: [
      item('rename', text('Rename'), session.canRename ? undefined : text('Change its name in the text')),
      item('export', text('Export')),
    ],
  };
}
