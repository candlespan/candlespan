import { button, hasTouch, iconButton, nameButton, wordButton } from '../../controls/button.ts';
import { element, focusedIn, setText, shielded } from '../../controls/element.ts';
import { BIN, CLOCK, CROSS, PLUS } from '../../controls/icons.ts';
import { isOfInputMethod } from '../../controls/input-method.ts';
import { menuButton, type MenuButtonContent, type MenuOpener } from '../../controls/menu-button.ts';
import { markOpen } from '../../controls/open-mark.ts';
import { itemStyle } from '../../controls/popup.ts';
import { setState } from '../../controls/state.ts';
import type { ModuleChart } from '../../module-types.ts';
import type { ScriptProblem } from '../types.ts';
import { markFocus } from './code-view.ts';
import { earlierView } from './earlier-view.ts';
import { functionsView, type FunctionsEvents, type Help } from './functions-view.ts';
import type { EarlierTexts } from './earlier.ts';
import { importView, ofAnother, type ImportEvents } from './import-view.ts';
import type { Importing } from './importing.ts';
import type { Mark } from './messages.ts';
import type { Outcome } from './session.ts';
import { sayStay } from './stays.ts';
import { whereKept, type Kept, type WhereKeptEvents } from './where-kept.ts';

/** CSS pixels beside the chart. The chart gives at most half of the width. */
const WIDTH = 560;
const BORDER = '1px solid var(--candlespan-border)';
const RED = 'var(--candlespan-destructive)';

export interface Shown extends Kept {
  /** Its caption is the name of the script. */
  readonly list: MenuButtonContent;
  readonly actions: MenuButtonContent;
  /** What the last press has done that "Undo" takes back. */
  readonly undoable: string | null;
  /** How many scripts the last file has. */
  readonly exported: number | null;
  /** null: never saved. */
  readonly version: number | null;
  readonly isUnsaved: boolean;
  /** Its text comes from a file, and it was never saved. */
  readonly isForeign: boolean;
  /** The author of the script that it is a copy of. */
  readonly copiedFrom: string | null;
  readonly hasError: boolean;
  /** The version that the charts show in place of the newest one, which has an error. */
  readonly working: number | null;
  readonly outcome: Outcome | null;
  /** A file with several scripts stands in the place of the text. */
  readonly importing: Importing | null;
  /** The storage can delete. */
  readonly canRemove: boolean;
  /** The script that is open has older texts, and can go. */
  readonly hasEarlier: boolean;
  readonly canDelete: boolean;
  /** Older texts of the script do too. */
  readonly earlier: EarlierTexts | null;
  /** What a script can call does too. */
  readonly help: Help | null;
  /** That dates are written in. */
  readonly locale: string | undefined;
  readonly checked: readonly Mark[];
  /** Monaco stands there, where Tab indents. */
  readonly isLarge: boolean;
}

export interface PanelEvents extends WhereKeptEvents {
  close(): void;
  /** Escape, or the Back key of a phone. */
  back(): void;
  /** An item of `list` and of `actions`. */
  pick(key: string): void;
  act(key: string, opener: MenuOpener): void;
  create(): void;
  openEarlier(): void;
  remove(): void;
  undo(): void;
  readonly import: ImportEvents;
  pickEarlier(version: number): void;
  restore(): void;
  loadEarlier(): void;
  closeEarlier(): void;
  openFunctions(): void;
  readonly functions: FunctionsEvents;
  save(): void;
  keepAsCopy(): void;
  /** The version that somebody else has saved. */
  openTheirs(): void;
  /** To the version that works. */
  goBack(): void;
  goTo(line: number, column: number | null): void;
}

export interface Panel {
  readonly element: HTMLElement;
  /** The text goes in here. */
  readonly host: HTMLElement;
  show(shown: Shown): void;
  focus(): void;
  destroy(): void;
}

/**
 * All around the text: name, state, "Save", and what came out of it. It knows nothing of scripts and no storage. `phone`: what
 * came out of a save stands above the text, where no keyboard covers it.
 */
export function createPanel(text: ModuleChart['text'], phone: boolean, events: PanelEvents): Panel {
  const panel = shielded(
    null,
    'section',
    {
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      width: '100%',
      height: '100%',
      outline: 'none',
      // Monaco gets the color of what it stands on.
      background: 'inherit',
      fontSize: '13px',
      lineHeight: '20px',
    },
    { 'data-part': 'script-editor', tabindex: '-1' },
  );
  markOpen(panel);
  panel.addEventListener('keydown', (event) => {
    // Not that of an input method, nor what a menu has taken. In the text it would close the editor by mistake.
    if (
      event.key !== 'Escape' ||
      isOfInputMethod(event) ||
      event.defaultPrevented ||
      host.contains(event.target as Node)
    ) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    events.back();
  });
  // Gives the panel its width beside the chart, and takes what there is below it. What is in it has no say in that.
  shielded(panel, 'div', { display: 'block', flex: 'none', width: `${WIDTH}px`, maxWidth: '100%', height: '0' });
  const body: HTMLElement = shielded(null, 'div', {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 auto',
    minHeight: '0',
    overflowY: 'auto',
    background: 'inherit',
  });
  const muted = { color: 'var(--candlespan-muted-foreground)' };
  const line = (style: Partial<CSSStyleDeclaration> = {}, parent = body) =>
    shielded(parent, 'div', {
      display: 'flex',
      flex: 'none',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '4px 8px',
      overflowWrap: 'anywhere',
      ...style,
    });

  // The menus open below it.
  const head = line({ position: 'relative', padding: '8px 44px 8px 12px', borderBottom: BORDER }, panel);
  // They end inside of the panel, which cuts off the rest.
  const measure = () =>
    head.style.setProperty('--candlespan-height', `${panel.clientHeight - head.offsetTop - head.offsetHeight}px`);
  head.addEventListener('click', measure, { capture: true });
  panel.append(body);
  const files = importView(text, events.import);
  const texts = earlierView(text, {
    pick: events.pickEarlier,
    restore: events.restore,
    again: events.loadEarlier,
    close: events.closeEarlier,
  });
  const functions = functionsView(text, events.functions);
  for (const { element } of [files, texts, functions]) {
    panel.append(Object.assign(element, { style: `${element.style.cssText};padding:12px` }));
  }
  const nothing: MenuButtonContent = { name: '', caption: '', items: [] };
  const scripts = menuButton({ width: 260, phone: false, pick: events.pick }, nothing);
  const actions = menuButton({ width: 220, phone: false, kind: 'icon', pick: events.act }, nothing);
  const signs = line({ flexWrap: 'nowrap', gap: '2px' }, head);
  const create = iconButton(signs, PLUS, '', 24);
  create.addEventListener('click', events.create);
  const earlier = iconButton(signs, CLOCK, '', 24);
  earlier.addEventListener('click', events.openEarlier);
  const remove = iconButton(signs, BIN);
  remove.addEventListener('click', events.remove);
  head.prepend(scripts.element);
  signs.append(actions.element);
  const state = shielded(
    head,
    'div',
    { display: 'block', flex: '1 1 60px', ...muted },
    { 'data-part': 'script-state' },
  );
  const save = button(head, {}, { fill: 'primary', color: 'primary-foreground', main: true });
  if (phone) {
    save.style.marginLeft = 'auto';
    Object.assign(state.style, { order: '1', flexBasis: '100%', marginRight: '-32px' });
  }
  const host = shielded(body, 'div', {
    display: 'block',
    position: 'relative',
    flex: '1 1 240px',
    minHeight: '120px',
    overflow: 'hidden',
    background: 'inherit',
  });
  const below = shielded(null, 'div', {
    display: 'flex',
    flexDirection: 'column',
    flex: 'none',
    gap: '8px',
    padding: '10px 12px',
    [phone ? 'borderBottom' : 'borderTop']: BORDER,
  });
  if (phone) {
    host.before(below);
  } else {
    body.append(below);
  }
  const keys = line(muted, below);
  const list = shielded(below, 'ul', {
    display: 'block',
    flex: '0 1 auto',
    maxHeight: '96px',
    minHeight: '0',
    overflow: 'auto',
    margin: '0 -8px',
    padding: '0',
    listStyle: 'none',
  });
  const foot = line({ gap: '8px 12px' }, below);
  save.addEventListener('click', () => save.getAttribute('aria-busy') === 'true' || events.save());
  // It is in the page before its text is, or no screen reader says it.
  const result = shielded(foot, 'div', { display: 'block', flex: '1 1 200px' }, { role: 'status' });
  const goBack = wordButton(foot, '');
  goBack.addEventListener('click', events.goBack);
  const theirs = wordButton(foot, '');
  theirs.addEventListener('click', events.openTheirs);
  const copy = wordButton(foot, '');
  copy.addEventListener('click', events.keepAsCopy);
  const newsLine = line({}, below);
  const done = shielded(newsLine, 'div', { display: 'block' }, { role: 'status' });
  const undo = wordButton(newsLine, '');
  undo.addEventListener('click', events.undo);
  const last = line({ padding: '8px 12px', borderTop: BORDER, flexWrap: phone ? 'nowrap' : 'wrap' });
  const kept = whereKept(text, last, events);
  const openFunctions = wordButton(last, '');
  openFunctions.style.marginLeft = 'auto';
  openFunctions.addEventListener('click', events.openFunctions);
  // At the end for the Tab key, which should begin with the text.
  const cross = iconButton(panel, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: hasTouch() ? '10px' : '14px', right: '10px' });
  cross.addEventListener('click', events.close);

  const newerText = ({ script }: { readonly script: { readonly name: string } | null }) =>
    script
      ? text('{script} was saved somewhere else', { script: script.name })
      : text('This script was deleted somewhere else');
  const resultOf = ({ outcome, version, isForeign, copiedFrom, locale }: Shown): string => {
    if (!outcome && isForeign) {
      return `${ofAnother(text)}. ${text('Press Add to chart to see it')}`;
    }
    if (!outcome && copiedFrom !== null && version === null) {
      return text('Your own copy. The script of {author} stays as it is', { author: copiedFrom });
    }
    if (!outcome) {
      return version === null ? text('Press Add to chart to see it') : '';
    }
    switch (outcome.type) {
      case 'saving':
        return text('Checking');
      case 'no bars':
        return text('The chart has no prices yet to try it with');
      case 'failed':
        return text('Not saved. {problem}', { problem: text(outcome.problem.text, outcome.problem.values) });
      case 'newer':
        return newerText(outcome);
      case 'not deleted': {
        const { why } = outcome;
        return text('Not deleted. {problem}', {
          problem: why.type === 'newer' ? newerText(why) : text(why.problem.text, why.problem.values),
        });
      }
      case 'saved': {
        const { problems, script, stays = [] } = outcome;
        if (!problems.length) {
          return [
            text('Saved. The chart shows this version'),
            ...stays.map((each) => sayStay(each, text, locale)),
          ].join('. ');
        }
        return script.program
          ? text('Your text is saved. The chart still shows version {version}', { version: script.program.version })
          : text('Your text is saved. It is not on the chart yet, because of this');
      }
    }
  };
  const problemsOf = ({ outcome, checked }: Shown) => {
    const ofRun =
      outcome?.type === 'saved'
        ? outcome.problems.map((each) => ({ ...each, text: text(each.text, each.values) }))
        : [];
    // Where both name a line, the reason of the run counts.
    return [...ofRun, ...checked.filter(({ line }) => !ofRun.some((each) => each.line === line))];
  };
  let shownProblems = '';
  const showProblems = (problems: readonly (Mark | Pick<ScriptProblem, 'line' | 'column' | 'text'>)[]) => {
    const now = JSON.stringify(problems);
    // The one with the focus stays while nothing about them has changed.
    if (now === shownProblems) {
      return;
    }
    shownProblems = now;
    const hadFocus = list.contains(focusedIn(list));
    list.replaceChildren();
    list.style.display = problems.length ? 'block' : 'none';
    for (const { line, column, text: problem } of problems) {
      const row = element(list, 'li', { display: 'block', margin: '0', padding: '0' });
      const isPlace = line !== null;
      const part = shielded(row, isPlace ? 'button' : 'div', {
        ...itemStyle(),
        minHeight: '0',
        padding: '4px 8px',
        cursor: isPlace ? 'pointer' : 'auto',
        ...(isPlace ? {} : { color: RED }),
      });
      if (isPlace) {
        const place = shielded(part, 'b', { color: RED, fontWeight: '600', whiteSpace: 'pre', pointerEvents: 'none' });
        place.textContent = text('line {line}: {problem}', { line, problem: '' });
        part.append(problem);
      } else {
        part.textContent = problem;
      }
      if (isPlace) {
        markFocus(part);
        part.addEventListener('click', () => events.goTo(line, column));
      }
    }
    if (hadFocus) {
      save.focus({ preventScroll: true });
    }
  };

  return {
    element: panel,
    host,
    show(shown) {
      files.show(shown.importing, shown.canRemove);
      texts.show(shown.earlier, shown.locale);
      functions.show(shown.help);
      body.style.display = shown.importing || shown.earlier || shown.help ? 'none' : 'flex';
      const { version, isUnsaved, hasError, outcome, isLarge } = shown;
      const isSaving = outcome?.type === 'saving';
      panel.setAttribute('aria-label', text('Script editor'));
      scripts.show(shown.list);
      actions.show(shown.actions);
      nameButton(create, text('New script'));
      nameButton(earlier, text('Earlier versions'));
      earlier.style.display = shown.hasEarlier ? 'flex' : 'none';
      nameButton(remove, text('Delete'));
      remove.style.display = shown.canDelete ? 'flex' : 'none';
      const news = [
        ...(shown.exported === null ? [] : [text('Exported: {count}', { count: shown.exported })]),
        ...(shown.undoable === null ? [] : [shown.undoable]),
      ];
      setText(done, news.join('. '));
      setText(undo, text('Undo'));
      undo.style.display = shown.undoable === null ? 'none' : 'flex';
      newsLine.style.display = news.length ? 'flex' : 'none';
      const states = [
        ...(version === null ? [] : [text('Version {version}', { version })]),
        ...(isUnsaved ? [text('not saved')] : hasError ? [text('has an error')] : []),
      ];
      setText(state, states.join(', '));
      setText(save, version === null ? text('Add to chart') : text('Save'));
      if (save.getAttribute('aria-busy') !== String(isSaving)) {
        setState(save, 'aria-busy', isSaving);
      }
      setText(result, resultOf(shown));
      result.style.color = outcome && ['failed', 'newer', 'not deleted'].includes(outcome.type) ? RED : muted.color;
      const isNewer = outcome?.type === 'newer';
      goBack.style.display = shown.working === null || isNewer ? 'none' : 'flex';
      setState(goBack, 'aria-disabled', isSaving);
      setText(goBack, shown.working === null ? '' : text('Go back to version {version}', { version: shown.working }));
      theirs.style.display = isNewer && outcome.script ? 'flex' : 'none';
      setText(theirs, text('Open that one'));
      copy.style.display = isNewer ? 'flex' : 'none';
      setText(copy, text('Keep mine as a copy'));
      showProblems(problemsOf(shown));
      setText(keys, text('Tab indents. Escape, then Tab leaves the text'));
      keys.style.display = isLarge ? 'flex' : 'none';
      kept.show(shown);
      setText(openFunctions, text('Functions'));
      nameButton(cross, text('Close'));
    },
    focus: () => panel.focus({ preventScroll: true }),
    destroy() {
      scripts.destroy();
      actions.destroy();
    },
  };
}
