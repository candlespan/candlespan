import { button, wordButton } from '../../controls/button.ts';
import { element, setText, shielded } from '../../controls/element.ts';
import { itemStyle } from '../../controls/popup.ts';
import type { ModuleChart } from '../../module-types.ts';
import { codeView, markFocus, markPicked } from './code-view.ts';
import type { EarlierTexts } from './earlier.ts';

export interface EarlierView {
  readonly element: HTMLElement;
  /** `locale`: that dates are written in. */
  show(earlier: EarlierTexts | null, locale: string | undefined): void;
}

export interface EarlierEvents {
  pick(version: number): void;
  restore(): void;
  again(): void;
  close(): void;
}

/** The older texts of a script, to look at and to restore. It stands in the place of the text. */
export function earlierView(text: ModuleChart['text'], events: EarlierEvents): EarlierView {
  const view = shielded(
    null,
    'div',
    { display: 'none', flexDirection: 'column', flex: '1 1 auto', gap: '8px', minHeight: '0' },
    { 'data-part': 'script-earlier' },
  );
  const list = shielded(
    view,
    'ul',
    {
      display: 'block',
      flex: '0 1 auto',
      maxHeight: '35%',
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
  const main = button(foot, {}, { fill: 'primary', color: 'primary-foreground', main: true });
  const back = wordButton(foot, '');
  const status = shielded(
    foot,
    'div',
    { display: 'block', flex: '1 1 200px', overflowWrap: 'anywhere' },
    { role: 'status' },
  );
  let hasFailed = false;
  main.addEventListener('click', () => (hasFailed ? events.again() : events.restore()));
  back.addEventListener('click', events.close);
  let drawn: unknown;
  let buttons: { readonly version: number; readonly part: HTMLElement }[] = [];

  return {
    element: view,
    show(earlier, locale) {
      view.style.display = earlier ? 'flex' : 'none';
      if (!earlier) {
        return;
      }
      const { list: found, picked, problem } = earlier;
      hasFailed = problem !== null;
      list.setAttribute('aria-label', text('Earlier versions'));
      const now = `${earlier.id} ${locale} ${found?.map(({ version }) => version)}`;
      if (now !== drawn) {
        drawn = now;
        // The calendar of the time axis.
        const look = { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' } as const;
        const format = new Intl.DateTimeFormat(locale, look);
        list.replaceChildren();
        buttons = (found ?? []).map(({ version, at: time }) => {
          const part = shielded(
            element(list, 'li', { display: 'block', margin: '0', padding: '0' }),
            'button',
            { ...itemStyle(), alignItems: 'center' },
            { type: 'button' },
          );
          part.textContent = `${text('Version {version}', { version })}, ${format.format(time)}`;
          markFocus(part);
          part.addEventListener('click', () => events.pick(version));
          return { version, part };
        });
      }
      for (const { version, part } of buttons) {
        markPicked(part, version === picked?.version);
      }
      code.style.display = picked ? 'block' : 'none';
      setText(code, picked?.source ?? '');
      if (picked) {
        code.setAttribute('aria-label', text('Version {version}', { version: picked.version }));
      }
      main.style.display = picked || hasFailed ? 'flex' : 'none';
      setText(main, hasFailed ? text('Try again') : text('Restore'));
      setText(back, text('Back to the script'));
      const why = problem && text(problem.text, problem.values);
      setText(status, why ?? (!found ? text('Loading') : found.length ? '' : text('There is no earlier version yet')));
    },
  };
}
