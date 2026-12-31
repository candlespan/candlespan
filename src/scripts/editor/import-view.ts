import { button, wordButton } from '../../controls/button.ts';
import { element, setText, shielded } from '../../controls/element.ts';
import { itemStyle } from '../../controls/popup.ts';
import type { ModuleChart } from '../../module-types.ts';
import { codeView, markFocus, markPicked } from './code-view.ts';
import type { Found, Importing } from './importing.ts';

/** Names at once in the list. */
const PAGE = 200;

export interface ImportView {
  readonly element: HTMLElement;
  show(importing: Importing | null, canUndo: boolean): void;
}

export interface ImportEvents {
  pick(found: Found): void;
  start(): void;
  stop(): void;
  undo(): void;
  close(): void;
}

/** What a trader has to know before they start a text that is not theirs. */
export const ofAnother = (text: ModuleChart['text']): string =>
  text(
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account',
  );

/** What is in a file with several scripts, each with its text, before a press stores them. It stands in the place of the text. */
export function importView(text: ModuleChart['text'], events: ImportEvents): ImportView {
  const view = shielded(
    null,
    'div',
    { display: 'none', flexDirection: 'column', flex: '1 1 auto', gap: '8px', minHeight: '0' },
    { 'data-part': 'script-import' },
  );
  const line = shielded(view, 'div', {
    display: 'block',
    flex: 'none',
    overflowWrap: 'anywhere',
    color: 'var(--candlespan-muted-foreground)',
  });
  // Safari gives a list without marks no role by itself.
  const list = shielded(
    view,
    'ul',
    {
      display: 'block',
      flex: '0 1 auto',
      maxHeight: '35%',
      minHeight: '64px',
      overflow: 'auto',
      margin: '0',
      padding: '0',
      listStyle: 'none',
    },
    { role: 'list' },
  );
  const code = codeView(view);
  const foot = shielded(view, 'div', {
    display: 'flex',
    flex: 'none',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px 12px',
  });
  const start = button(foot, {}, { fill: 'primary', color: 'primary-foreground', main: true });
  const undo = wordButton(foot, '');
  const end = wordButton(foot, '');
  const status = shielded(
    foot,
    'div',
    { display: 'block', flex: '1 1 200px', overflowWrap: 'anywhere' },
    { role: 'status' },
  );
  let isRunning = false;
  start.addEventListener('click', events.start);
  undo.addEventListener('click', events.undo);
  end.addEventListener('click', () => (isRunning ? events.stop() : events.close()));
  let of: Importing | null = null;
  let most = PAGE;
  let listed = '';
  let buttons: { readonly found: Found; readonly part: HTMLElement }[] = [];

  const statusOf = ({ done, withError, rest, problem, kept }: Importing): string => {
    const reason = problem
      ? text(problem.text, problem.values)
      : kept
        ? text('Not deleted, because they were changed since: {count}', { count: kept })
        : '';
    if (!done) {
      return reason;
    }
    const count = done;
    const now = rest.length
      ? text('Imported: {count} of {all}', { count, all: count + rest.length })
      : withError
        ? text('Imported: {count}, with an error: {failed}', { count, failed: withError })
        : text('Imported: {count}', { count });
    return [now, reason].filter(Boolean).join('. ');
  };
  const showList = ({ rest, there, left }: Importing) => {
    const rows = [
      ...rest.map((found) => ({ name: found.name, found, note: '' })),
      ...there.map((found) => ({ name: found.name, found, note: text('already there') })),
      ...left.map(({ name, problem }) => ({
        name,
        found: null,
        note: text('Not imported: {problem}', { problem: text(problem.text, problem.values) }),
      })),
    ];
    const now = JSON.stringify([most, rows.map(({ name, note }) => [name, note])]);
    if (now === listed) {
      return;
    }
    listed = now;
    list.replaceChildren();
    buttons = [];
    for (const { name, found, note } of rows.slice(0, most)) {
      const row = element(list, 'li', { display: 'block', margin: '0', padding: '0', overflowWrap: 'anywhere' });
      const part = shielded(
        row,
        found ? 'button' : 'div',
        { ...itemStyle(), alignItems: 'center', ...(!found && { cursor: 'auto' }) },
        found ? { type: 'button' } : {},
      );
      part.textContent = name;
      if (note) {
        shielded(part, 'span', {
          display: 'inline',
          marginLeft: '8px',
          color: 'var(--candlespan-muted-foreground)',
        }).textContent = note;
      }
      if (!found) {
        continue;
      }
      markFocus(part);
      part.addEventListener('click', () => events.pick(found));
      buttons.push({ found, part });
    }
    const more = rows.length - most;
    if (more <= 0) {
      return;
    }
    const next = wordButton(
      element(list, 'li', { display: 'block', margin: '0', padding: '4px 0' }),
      text('and {count} more', { count: more }),
    );
    next.addEventListener('click', () => {
      const first = most;
      most += PAGE;
      if (of) {
        showList(of);
      }
      list.children[first]?.querySelector('button')?.focus();
    });
  };

  return {
    element: view,
    show(importing, canUndo) {
      view.style.display = importing ? 'flex' : 'none';
      if (importing !== of) {
        most = PAGE;
      }
      of = importing;
      if (!importing) {
        return;
      }
      const { rest, picked, done } = importing;
      ({ isRunning } = importing);
      setText(line, ofAnother(text));
      list.setAttribute('aria-label', text('Import'));
      showList(importing);
      for (const { found, part } of buttons) {
        markPicked(part, found === picked);
      }
      code.style.display = picked ? 'block' : 'none';
      setText(code, picked?.source ?? '');
      if (picked) {
        code.setAttribute('aria-label', picked.name);
      }
      setText(start, text('Import ({count})', { count: rest.length }));
      start.style.display = rest.length && !isRunning ? 'flex' : 'none';
      setText(undo, text('Undo'));
      undo.style.display = done && canUndo && !isRunning ? 'flex' : 'none';
      setText(end, isRunning ? text('Stop the import') : text('Close'));
      setText(status, statusOf(importing));
    },
  };
}
