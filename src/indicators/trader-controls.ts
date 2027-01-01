import { setKind } from '../controls/capsule.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { leavesWithOthers } from '../controls/leave.ts';
import type { MenuOpener } from '../controls/menu-button.ts';
import type { ControlPlace } from '../controls/place.ts';
import { fromRow } from '../controls/popup.ts';
import { spokenText } from '../controls/spoken.ts';
import { setState } from '../controls/state.ts';
import { pageOpener, type Surface } from '../controls/surface.ts';
import type { LegendRow, ModuleChart } from '../module-types.ts';
import type { Language } from '../types.ts';
import type { Undo } from '../undo.ts';
import { isWaiting, type ActiveItem, type ActiveList, type ListItem } from './active-list.ts';
import type { Group } from './catalog.ts';
import type { Guest } from './guests.ts';
import { titleOf } from './indicator-layer.ts';
import { shownText } from './later-row.ts';
import type { ShownText } from './later.ts';
import { createMenu, type Door, type Lock } from './menu.ts';
import type { AnyIndicator } from './options.ts';
import type { SetsPart, UsedSet } from './sets/types.ts';
import { openSettings, WIDTH, type SettingsForm } from './settings-form.ts';
import type { Moved } from './undo-row.ts';

export interface TraderControls {
  /** `place`: of the button. `false`: only the page opens the menu and the settings. */
  show(groups: readonly Group[], place: ControlPlace | false): void;
  readonly menu: Surface;
  readonly settings: Omit<Surface, 'open'> & { open(key: string, at?: HTMLElement): void };
  /** Takes everything off the chart. */
  hide(): void;
  /** The buttons in the legend row of `item`. */
  actions(item: ActiveItem, title: string): LegendRow['actions'];
  /** Why the chart shows no values with the inputs of `item`, or null. The form says it. */
  problemOf(item: ActiveItem, problem: ShownText | null): void;
  /** For a screen reader. */
  sayAdded(item: ListItem): void;
  /** Takes the last removal or reset back, and says it. */
  undo(): void;
}

/** What a trader changes the list with: the menu, the buttons in the legend and the settings. */
export function createTraderControls(
  chart: ModuleChart,
  list: ActiveList,
  undo: Undo<ListItem, UsedSet | Moved>,
  {
    reload,
    doors,
    editorOf,
    lockOf,
    sets,
    menu: own,
    guest,
  }: {
    reload(id: string): void;
    doors(): readonly Door[];
    editorOf(id: string): (() => void) | undefined;
    lockOf(id: string): Lock | undefined;
    readonly sets: SetsPart | undefined;
    /** Of another module than `indicators`. `pick` instead of putting one on the list. */
    readonly menu?: { name(): string; readonly icon: string; pick(id: string): void } | undefined;
    /** Whose things are in this menu too. */
    guest?(): Guest | null;
  },
): TraderControls {
  const { text } = chart;
  const root = shielded(null, 'div', { display: 'block' });
  setKind(root, 'word');
  const news = spokenText(root, { 'aria-live': 'polite' });
  const sayAdded = (item: ListItem) => {
    if (isWaiting(item)) {
      return;
    }
    const indicator = titleOf(item, text, language.locale);
    // Empty until the next frame, or the same one again would not be announced.
    setText(news, '');
    requestAnimationFrame(() => setText(news, text('{indicator} added', { indicator })));
  };
  const menu = createMenu(text, {
    pick(id) {
      const host = guest?.();
      if (host?.entries.some((entry) => entry.id === id)) {
        host.pick(id);
      } else if (own) {
        own.pick(id);
      } else {
        sayAdded(list.add(id));
      }
    },
    named: own,
    reload: ({ prefix }) => reload(prefix),
    reset: () => undo.reset(),
    canReset: () => undo.canReset,
    doors,
    lockOf,
    sets,
  });
  root.append(menu.element);
  let settings: { item: ActiveItem; form: SettingsForm } | undefined;
  /** By the key of the item. Another definition under this key has not said it. */
  const problems = new Map<string, { readonly indicator: AnyIndicator; readonly why: ShownText }>();
  let language!: Language;
  let takeOff: (() => void) | undefined;
  let at: ControlPlace | false | undefined;
  const [menuAt, settingsAt] = [pageOpener(chart), pageOpener(chart)];

  const sayProblem = () => {
    if (!settings) {
      return;
    }
    const { item, form } = settings;
    const problem = problems.get(item.key);
    form.say(problem?.indicator === item.indicator ? shownText(text, problem.why) : null);
  };
  chart.watch((state) => {
    ({ language } = state);
    menu.showTexts();
    settings?.form.speak(language);
    sayProblem();
  });

  const itemOf = (key: string) => list.items.find((item) => item.key === key);
  /** Undefined too if another indicator has its key, as in another layout. */
  const nowOf = ({ key, indicator }: ActiveItem) => {
    const item = itemOf(key);
    return item?.indicator === indicator ? item : undefined;
  };

  /** To the button that opened the settings, or to the chart if that cannot take it any more. */
  const returnFocus = (item: ActiveItem, opener: HTMLElement) => {
    // The button of an indicator that was removed goes with the next frame.
    if (nowOf(item)) {
      opener.focus({ preventScroll: true });
    }
    // A low chart hides the rows that do not fit, and then the page stays where it is.
    if (focusedIn(opener) !== opener) {
      return chart.focus();
    }
    // The page may have scrolled up to the form.
    opener.scrollIntoView({ block: 'nearest' });
  };

  const openAt = (item: ActiveItem, { host, place, focus }: MenuOpener, toggled?: (isOpen: boolean) => void) => {
    const { key } = item;
    settings?.form.close();
    const form = openSettings(host, place(WIDTH), item, text, {
      change: (inputs) => list.change(key, inputs),
      close(hadFocus) {
        settings = undefined;
        toggled?.(false);
        if (hadFocus) {
          focus();
        }
      },
      report: chart.reportError,
    });
    settings = { item, form };
    sayProblem();
    toggled?.(true);
    form.speak(language);
    form.focus();
  };
  const place = () => fromRow(WIDTH, '40%');
  const open = (key: string, opener: HTMLElement) => {
    const item = itemOf(key);
    if (!item) {
      return;
    }
    if (settings?.item.key === key) {
      return settings.form.focus();
    }
    openAt(item, { host: root, place, focus: () => returnFocus(item, opener) }, (isOpen) =>
      setState(opener, 'aria-expanded', isOpen),
    );
  };

  list.watch(() => {
    menu.showTexts();
    for (const key of [...problems.keys()]) {
      if (!itemOf(key)) {
        problems.delete(key);
      }
    }
    if (!settings) {
      return;
    }
    const item = nowOf(settings.item);
    if (item) {
      settings.form.setInputs(item.inputs);
    } else {
      settings.form.close();
    }
  });

  const hide = () => {
    // First, or the focus would be nowhere, and a dialog of the page that keeps it would take it.
    if (root.contains(focusedIn(root))) {
      chart.focus();
    }
    menu.close();
    settings?.form.close();
    takeOff?.();
    takeOff = undefined;
  };

  const openForPage = (key: string, at?: HTMLElement) => {
    const item = itemOf(key);
    // One without inputs has nothing to set.
    if (!item || !Object.keys(item.indicator.inputs).length) {
      return;
    }
    let forget = () => {};
    openAt(item, settingsAt(at, { host: root, place, focus: () => {} }), (isOpen) => !isOpen && forget());
    forget = leavesWithOthers(() => settings?.form.close());
  };

  return {
    show(groups, place) {
      menu.setGroups(groups);
      if (at !== undefined && place !== at) {
        hide();
      }
      at = place;
      if (takeOff) {
        return;
      }
      if (place) {
        root.append(news);
      }
      // Without a button what a screen reader hears still has to be in the page.
      takeOff = place ? chart.addElement(place, root) : chart.addElement('over', news);
    },
    hide,
    menu: {
      get isOpen() {
        return menu.isOpen;
      },
      open: (at) => menu.open(menuAt(at, menu.opener)),
      close: () => menu.close(),
    },
    settings: {
      get isOpen() {
        return settings !== undefined;
      },
      open: openForPage,
      close: () => settings?.form.close(),
    },
    problemOf({ key, indicator }, why) {
      if (why) {
        problems.set(key, { indicator, why });
      } else {
        problems.delete(key);
      }
      if (settings?.item.key === key) {
        sayProblem();
      }
    },
    sayAdded,
    undo() {
      const { last } = undo;
      undo.undo();
      if (last?.is === 'removed') {
        sayAdded(last.item);
      }
    },
    actions({ key, indicator, entry }, title) {
      const labels = { indicator: title };
      const remove = {
        icon: 'remove',
        label: text('Remove {indicator}', labels),
        run: () => undo.remove(key),
      } as const;
      const show = editorOf(indicator.id);
      const hide = entry.hidden
        ? ({ icon: 'show', label: text('Show {indicator}', labels), run: () => list.hide(key, false) } as const)
        : ({ icon: 'hide', label: text('Hide {indicator}', labels), run: () => list.hide(key, true) } as const);
      return [
        // One without inputs has nothing to set.
        ...(Object.keys(indicator.inputs).length
          ? [
              {
                icon: 'settings' as const,
                label: text('Settings of {indicator}', labels),
                run: (button: HTMLElement) => (at ? open(key, button) : openForPage(key, button)),
              },
            ]
          : []),
        ...(show ? [{ icon: 'edit' as const, label: text('Edit {indicator}', labels), run: show }] : []),
        hide,
        remove,
      ];
    },
  };
}
