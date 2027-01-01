import { menuButton, type MenuButtonContent, type MenuOpener } from '../controls/menu-button.ts';
import { openMenu, type MenuItem } from '../controls/menu.ts';
import { openValueForm } from '../controls/value-form.ts';
import { CLOCK, LEFT, PLUS } from '../controls/icons.ts';
import { pageOpener, type Surface } from '../controls/surface.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ChartState } from '../types.ts';
import type { EarlierLayout, LayoutInList, LayoutStore } from './types.ts';

const WIDTH = 260;
/** Two columns, one of them in two parts. In a square of 24. */
const ICON = 'M4 5h16v14H4zM12 5v14M12 12h8';
const RENAME = 'M4 20l1.2-4.6L16.4 4.2a2 2 0 0 1 2.9 0l.5.5a2 2 0 0 1 0 2.9L8.6 18.8z';
const REMOVE = 'M4.5 6.75h15M9.3 6.75V4.3h5.4v2.450M6.450 6.75l.9 12.9h9.3l.9-12.9';
const UNDO = 'M8 5L3.5 9.5L8 14M3.5 9.5H15a5 5 0 0 1 0 10H9';
const ALERT = 'M12 3.75l9.75 16.5H2.25zM12 9.75v4.5M12 17.25v.015';
/** Letters of a name on the button. */
const LONGEST = 18;

const ACTIONS = ['undo', 'copy', 'empty', 'rename', 'always', 'earlier', 'remove'] as const;
type Action = (typeof ACTIONS)[number];
/** In front of an id, which could be the name of an action. */
const LAYOUT = 'layout/';

const short = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1)}…` : name);

export interface LayoutsMenu extends Surface {
  readonly element: HTMLElement;
  /** What is stored or on the chart is something else now. */
  show(state: ChartState): void;
  destroy(): void;
}

/** The button with the name of the open layout, and its list. `removed`: one was, in this chart. */
export function layoutsMenu(
  store: LayoutStore,
  chart: Pick<ModuleChart, 'text' | 'reportError' | 'addElement' | 'focus'>,
  removed: () => void,
): LayoutsMenu {
  const { text, reportError } = chart;
  const openerOf = pageOpener(chart);
  let state!: ChartState;
  let next: { close(): void } | undefined; // what an item of the list has opened
  let asked: object | null = null; // the last question for earlier versions, until the trader does something else
  const isOpen = () => button.isOpen || next !== undefined;
  const nameOf = ({ name }: Pick<LayoutInList, 'name'>) => name ?? text('My layout');
  const openOne = () => store.state.layouts.find(({ id }) => id === store.state.open);
  const written = (time: number, isLong = false) => {
    const isToday = !isLong && new Date(time).toDateString() === new Date().toDateString();
    return new Intl.DateTimeFormat(state.language.locale, {
      ...(!isToday && { dateStyle: 'medium' }),
      timeStyle: 'short',
      calendar: 'gregory', // as on the time axis
    }).format(time);
  };

  /** Where the layouts of the trader are, if there is something to say. */
  const status = (): string | null => {
    const { savedAt, onlyOnThisPage, saving, loading, problem, onlyHere } = store.state;
    if (onlyOnThisPage) {
      return text('Only on this page');
    }
    if (saving === 'waiting') {
      return problem
        ? text('Not saved. {problem}', { problem: text(problem.text, problem.values) })
        : text('Not saved. Trying again');
    }
    if (loading === 'not-loaded') {
      return savedAt === null
        ? text('Layouts are not loaded. Nothing was deleted. Trying again')
        : text('Layouts may be old. Trying again');
    }
    if (saving === 'saving') {
      return text('Saving');
    }
    // It is still on the screen, and the next change stores it again.
    if (store.state.open !== null && !openOne()) {
      return text('Deleted on another device');
    }
    if (savedAt === null) {
      return null;
    }
    const time = { time: written(savedAt) };
    return onlyHere ? text('Saved {time}, only in this browser', time) : text('Saved {time}', time);
  };

  const content = (): MenuButtonContent => {
    const { layouts, onlyOnThisPage, saving, canUndo } = store.state;
    const open = openOne();
    const caption = open ? short(nameOf(open)) : text('Layouts');
    const saved = status();
    const isAtRisk = onlyOnThisPage || saving === 'waiting';
    const label = open ? `${text('Layouts')}: ${nameOf(open)}` : text('Layouts');
    const action = (key: Action, label: string, more: Partial<MenuItem> = {}): MenuItem => ({ key, label, ...more });
    return {
      name: text('Layouts'),
      caption,
      label: isAtRisk ? `${label}. ${saved}` : open ? label : undefined,
      icon: isAtRisk ? ALERT : ICON,
      alert: isAtRisk,
      captions: layouts.map((each) => short(nameOf(each))),
      items: [
        ...(canUndo
          ? [action('undo', text('Undo'), { icon: UNDO, note: undoText(text, canUndo, nameOf(canUndo)) })]
          : []),
        ...layouts.map((each, i): MenuItem => ({
          key: LAYOUT + each.id,
          label: nameOf(each),
          choice: { is: 'one', on: each === open },
          ...(i === 0 && { line: canUndo !== null, heading: text('Layouts') }),
          off: each.isNewer ? text('Needs a newer version of this page') : undefined,
        })),
        action('copy', text('New layout from this one'), { icon: PLUS, line: layouts.length > 0 }),
        action('empty', text('New empty layout'), { icon: ICON }),
        ...(open && !open.isNewer
          ? [
              action('rename', text('Rename'), { icon: RENAME, line: true, heading: text('This layout') }),
              action('earlier', text('Earlier versions'), { icon: CLOCK, leads: true }),
              action('always', text('Always open with {symbol}', { symbol: open.always ?? state.symbol }), {
                choice: { is: 'toggle', on: open.always !== null },
              }),
              action('remove', text('Delete'), { icon: REMOVE }),
            ]
          : []),
        // Who reads it has nothing to press there.
        ...(saved === null ? [] : [{ key: 'saved', label: saved, off: '', line: true }]),
      ],
    };
  };

  /** `take` gets a name that nobody else has. */
  const askName = (
    { host, place, focus }: MenuOpener,
    title: string,
    taker: string,
    start: string,
    take: (name: string) => void,
  ) => {
    next = openValueForm(
      host,
      place(WIDTH),
      { title, take: taker, start, attributes: { maxlength: '60' } },
      {
        take(typed) {
          const name = typed.trim();
          if (!name) {
            return text('A layout needs a name');
          }
          if (name !== start && store.state.layouts.some((each) => nameOf(each) === name)) {
            return text('There is a layout with this name');
          }
          take(name);
          return null;
        },
        close(hadFocus) {
          next = undefined;
          if (hadFocus) {
            focus();
          }
        },
      },
    );
  };

  const showEarlier = (id: string, all: readonly EarlierLayout[], at: MenuOpener) => {
    const none: MenuItem = {
      key: 'none',
      label: text('From before each break of 4 hours. There is none yet'),
      off: '',
      line: true,
    };
    const items = all.map(({ at }, i): MenuItem => ({ key: String(at), label: written(at, true), line: i === 0 }));
    const list = {
      name: text('Earlier versions'),
      items: [{ key: 'back', label: text('Back'), icon: LEFT }, ...(items.length ? items : [none])],
    };
    next = openMenu(at.host, { ...at.place(WIDTH), zIndex: '2' }, list, {
      pick(key) {
        if (key === 'back') {
          return button.open(at);
        }
        store.goBack(id, Number(key));
        removed();
      },
      close(hadFocus) {
        next = undefined;
        if (hadFocus) {
          at.focus();
        }
      },
    });
  };

  const run = (action: Action, at: MenuOpener) => {
    const open = openOne();
    asked = null;
    if (action === 'undo') {
      store.undo();
    } else if (action === 'copy') {
      askName(at, text('New layout from this one'), text('Create'), '', (name) => store.create(name));
    } else if (action === 'empty') {
      askName(at, text('New empty layout'), text('Create'), '', (name) => store.create(name, 'page'));
    } else if (!open) {
      return;
    } else if (action === 'rename') {
      askName(at, text('Rename'), text('Save'), nameOf(open), (name) => store.rename(open.id, name));
    } else if (action === 'always') {
      store.setAlways(open.id, open.always === null ? state.symbol : null);
    } else if (action === 'earlier') {
      const mine = (asked = {});
      store.earlier(open.id).then((all) => {
        // A server can take its time, and the trader can have gone on meanwhile.
        if (mine === asked && !isOpen() && openOne()?.id === open.id) {
          showEarlier(open.id, all, at);
        }
      }, reportError);
    } else {
      store.remove(open.id);
      removed();
    }
  };

  const button = menuButton(
    {
      width: WIDTH,
      phone: true,
      kind: 'word',
      pick(key, at) {
        if (key.startsWith(LAYOUT)) {
          store.open(key.slice(LAYOUT.length));
        } else {
          run(key as Action, at);
        }
      },
    },
    { name: '', caption: '', items: [] },
  );
  return {
    element: button.element,
    get isOpen() {
      return isOpen();
    },
    open(at) {
      next?.close();
      button.open(openerOf(at, button.opener));
    },
    close() {
      asked = null;
      button.close();
      next?.close();
    },
    show(now) {
      state = now;
      button.show(content());
    },
    destroy() {
      asked = null;
      button.destroy();
      next?.close();
    },
  };
}

export const undoText = (text: ModuleChart['text'], { is }: { readonly is: 'removed' | 'went-back' }, name: string) =>
  is === 'removed'
    ? text('Layout {name} deleted', { name })
    : text('Layout {name} is an earlier version now', { name });
