import { menuButton, type MenuButton, type MenuOpener } from '../controls/menu-button.ts';
import type { MenuItem } from '../controls/menu.ts';
import type { ModuleChart } from '../module-types.ts';
import type { Group } from './catalog.ts';
import { shownText } from './later-row.ts';
import type { SetsPart } from './sets/types.ts';
import type { IndicatorSource, SourceState } from './source.ts';

/** With more of them the menu has a field to search. */
const MOST_AT_A_GLANCE = 10;

const LINE = 'M3 18l6-7.5 4.5 4.5 7.5-10.5';

/** The key of an item that is no indicator: none of them has an empty id. */
const DEFAULT = '';
/** Before the prefix of a list: a new one for it. */
const NEW = '\n';

type Unfinished = NonNullable<SourceState['groups'][number]['unfinished']>[number];

/** What an editor on this chart opens. */
export interface Door {
  readonly prefix: string;
  /** Those of its list that are not on offer, because they do not work. */
  readonly unfinished: readonly Unfinished[];
  show(id?: string): void;
}

export interface Menu extends Pick<MenuButton, 'element' | 'opener' | 'isOpen' | 'open'> {
  setGroups(groups: readonly Group[]): void;
  /** In the language of the chart, also while it is open. */
  showTexts(): void;
  close(): void;
}

/** Those with a heading of their own, in the order in which the first ones stand. Those without one come first. */
function byHeading(group: Group): readonly Group[] {
  if (group.title) {
    return [group];
  }
  const headings = new Set(['', ...group.indicators.map((each) => each.group ?? '')]);
  return [...headings]
    .map((heading) => ({
      ...group,
      title: heading ? { text: heading } : null,
      indicators: group.indicators.filter((each) => (each.group ?? '') === heading),
    }))
    .filter(({ indicators }) => indicators.length || group.status !== 'ready');
}

/** Of one that the customer does not have. */
export interface Lock {
  readonly reason: string;
  /** Tells the page of the press, if it wants to hear of it. */
  readonly press: (() => void) | undefined;
}

/**
 * A button and the list of indicators that it opens. `pick` gets the id of the one that the trader wants to add, `reload` a
 * list that has not arrived. The last item is "Default" while `canReset` is true. `doors`: asked each time the list opens.
 * `sets` has the first item. `named`: the button of another module that has such a menu.
 */
export function createMenu(
  text: ModuleChart['text'],
  on: {
    pick(id: string): void;
    reload(source: IndicatorSource): void;
    reset(): void;
    canReset(): boolean;
    doors(): readonly Door[];
    lockOf(id: string): Lock | undefined;
    readonly sets?: SetsPart | undefined;
    readonly named?: { name(): string; readonly icon: string } | undefined;
  },
): Menu {
  let groups: readonly Group[] = [];

  const isLong = () => groups.reduce((sum, { indicators }) => sum + indicators.length, 0) > MOST_AT_A_GLANCE;

  const itemsOfDoor = (door: Door): MenuItem[] =>
    [
      ...door.unfinished.map(({ id, name, note }) => ({ key: id, label: text(name), note: shownText(text, note) })),
      { key: `${NEW}${door.prefix}`, label: text('New script') },
    ].map((item, i) => ({ ...item, line: i === 0 }));
  const itemsOf = ({ title, indicators, source, status }: Group, i: number): MenuItem[] => {
    // While a list is not there no id begins with its prefix, so that can be the key.
    const key = source?.prefix ?? '';
    const items: MenuItem[] =
      status === 'loading'
        ? [{ key, label: text('Loading'), off: '' }]
        : status === 'not loaded'
          ? [{ key, label: text('Not loaded. Try again') }]
          : indicators.map(({ id, name, description = '', keywords = [], icon }) => {
              const lock = on.lockOf(id);
              return {
                key: id,
                icon,
                label: text(name),
                note: description && text(description),
                ...(lock && { locked: text(lock.reason), off: lock.press ? undefined : '' }),
                // In English too, which many traders use.
                words: [name, description, ...keywords, ...keywords.map((word) => text(word))].join(' '),
              };
            });
    const heading = title ? text(title.text, title.values) : undefined;
    return items.map((item, place) => (place ? item : { ...item, line: i > 0 || !!on.sets, heading }));
  };
  const content = () => ({
    name: on.named?.name() ?? text('Indicators'),
    caption: on.named?.name() ?? text('Indicators'),
    icon: on.named?.icon ?? LINE,
    items: [
      ...(on.sets ? [on.sets.item()] : []),
      ...groups.flatMap(byHeading).flatMap(itemsOf),
      ...on.doors().flatMap(itemsOfDoor),
      ...(on.canReset() ? [{ key: DEFAULT, label: text('Default'), line: true }] : []),
    ],
    search: isLong() ? { label: text('Search indicators'), nothing: text('No indicators found') } : undefined,
  });
  const pick = (key: string, at: MenuOpener) => {
    if (key === DEFAULT) {
      return on.reset();
    }
    if (key === on.sets?.item().key) {
      return on.sets.open(at);
    }
    const door = on
      .doors()
      .find(({ prefix, unfinished }) => key === `${NEW}${prefix}` || unfinished.some(({ id }) => id === key));
    if (door) {
      return door.show(key.startsWith(NEW) ? undefined : key);
    }
    const failed = groups.find(({ source, status }) => status === 'not loaded' && source?.prefix === key)?.source;
    const lock = on.lockOf(key);
    if (failed) {
      on.reload(failed);
    } else if (lock) {
      lock.press?.();
    } else {
      on.pick(key);
    }
  };
  const button = menuButton(
    { width: 280, phone: true, kind: 'word', pick, toggled: (isOpen) => isOpen && showTexts() },
    content(),
  );
  const showTexts = () => button.show(content());
  return {
    element: button.element,
    opener: button.opener,
    get isOpen() {
      return button.isOpen;
    },
    open: button.open,
    setGroups(next) {
      groups = next;
      showTexts();
    },
    showTexts,
    close: button.close,
  };
}
