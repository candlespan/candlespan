import { button, wordButton } from '../../controls/button.ts';
import { element, setText, shielded } from '../../controls/element.ts';
import { itemStyle } from '../../controls/popup.ts';
import type { ModuleChart } from '../../module-types.ts';
import { markFocus } from './code-view.ts';
import type { HelpItem } from './functions.ts';

export interface Help {
  readonly functions: readonly HelpItem[];
  readonly ofABar: readonly HelpItem[];
  /** What came of "Copy for an AI". */
  readonly copied: 'as text' | 'as file' | null;
}

export interface FunctionsEvents {
  pick(item: HelpItem): void;
  copy(): void;
  close(): void;
}

export interface FunctionsView {
  readonly element: HTMLElement;
  show(help: Help | null): void;
}

/** What a script can call, for a field that has no completion. It stands in the place of the text. */
export function functionsView(text: ModuleChart['text'], events: FunctionsEvents): FunctionsView {
  const view = shielded(
    null,
    'div',
    { display: 'none', flexDirection: 'column', flex: '1 1 auto', gap: '8px', minHeight: '0' },
    { 'data-part': 'script-functions' },
  );
  const lists = shielded(view, 'div', { display: 'block', flex: '1 1 auto', overflow: 'auto', minHeight: '0' });
  const listIn = () => {
    const heading = shielded(lists, 'div', {
      display: 'block',
      padding: '8px 8px 4px',
      color: 'var(--candlespan-muted-foreground)',
    });
    const list = shielded(
      lists,
      'ul',
      { display: 'block', margin: '0', padding: '0', listStyle: 'none' },
      { role: 'list' },
    );
    return (label: string, items: readonly HelpItem[]) => {
      setText(heading, label);
      list.setAttribute('aria-label', label);
      // They never change.
      if (list.childElementCount) {
        return;
      }
      for (const item of items) {
        const part = shielded(
          element(list, 'li', { display: 'block', margin: '0', padding: '0' }),
          'button',
          { ...itemStyle(), display: 'block', height: 'auto' },
          { type: 'button' },
        );
        const name = shielded(part, 'span', {
          display: 'block',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        });
        name.textContent = item.text;
        const about = shielded(part, 'span', {
          display: 'block',
          whiteSpace: 'normal',
          color: 'var(--candlespan-muted-foreground)',
        });
        about.textContent = item.about;
        markFocus(part);
        part.addEventListener('click', () => events.pick(item));
      }
    };
  };
  const [showFunctions, showBar] = [listIn(), listIn()];
  const foot = shielded(view, 'div', {
    display: 'flex',
    flex: 'none',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px 12px',
  });
  const copy = button(foot, {}, { fill: 'primary', color: 'primary-foreground', main: true });
  copy.addEventListener('click', events.copy);
  const back = wordButton(foot, '');
  back.addEventListener('click', events.close);
  const status = shielded(
    foot,
    'div',
    { display: 'block', flex: '1 1 200px', overflowWrap: 'anywhere' },
    { role: 'status' },
  );
  return {
    element: view,
    show(help) {
      view.style.display = help ? 'flex' : 'none';
      if (!help) {
        return;
      }
      showFunctions(text('Functions'), help.functions);
      showBar(text('What a bar has'), help.ofABar);
      setText(copy, text('Copy for an AI'));
      setText(back, text('Back to the script'));
      setText(
        status,
        !help.copied
          ? ''
          : help.copied === 'as text'
            ? text('Copied. Paste it into your AI and write what you want')
            : text('Nothing can be copied here, so it is a file now'),
      );
    },
  };
}
