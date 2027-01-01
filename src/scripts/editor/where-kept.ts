import { button, wordButton } from '../../controls/button.ts';
import { setText, shielded } from '../../controls/element.ts';
import { icon } from '../../controls/icons.ts';
import { setState } from '../../controls/state.ts';
import type { ModuleChart } from '../../module-types.ts';
import type { ScriptsState } from '../types.ts';

/** Out of a tray, in a square of 24. */
const UP = 'M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5';

export interface Kept {
  readonly onlyHere: boolean;
  /** The text is not saved, and nothing keeps it. */
  readonly endsWithPage: boolean;
  /** Those that a server does not have yet. */
  readonly waiting: ScriptsState['waiting'];
  /** All of the list is there. */
  readonly canExport: boolean;
}

export interface WhereKeptEvents {
  exportAll(): void;
  /** The trader reads why scripts can go. */
  explained(): void;
}

/** Where the scripts are kept, and what one can do about it. `line` is the last one of the panel, and the reason goes below it. */
export function whereKept(
  text: ModuleChart['text'],
  line: HTMLElement,
  events: WhereKeptEvents,
): { show(kept: Kept): void } {
  const muted = { color: 'var(--candlespan-muted-foreground)' };
  const onPage = shielded(line, 'div', { display: 'none', ...muted });
  const why = button(line, {}, { color: 'muted-foreground' });
  Object.assign(why.style, {
    flexShrink: '1',
    minWidth: '0',
    minHeight: '24px',
    padding: '0 2px',
    fontWeight: '400',
    textAlign: 'left',
  });
  const all = wordButton(line, '');
  icon(all, UP, {}, 24);
  const words = shielded(all, 'span', { pointerEvents: 'none' });
  all.style.gap = '6px';
  const reason = shielded(null, 'div', {
    display: 'none',
    flex: 'none',
    padding: '0 12px 10px',
    overflowWrap: 'anywhere',
    ...muted,
  });
  line.after(reason);
  let isOpen = false;
  let isHere = false;
  const showReason = () => {
    reason.style.display = isOpen && isHere ? 'block' : 'none';
    setState(why, 'aria-expanded', isOpen);
  };
  why.addEventListener('click', () => {
    isOpen = !isOpen;
    showReason();
    if (isOpen) {
      events.explained();
    }
  });
  all.addEventListener('click', () => all.getAttribute('aria-disabled') === 'true' || events.exportAll());

  return {
    show({ onlyHere, endsWithPage, waiting, canExport }) {
      isHere = onlyHere && !endsWithPage;
      onPage.style.display = endsWithPage || waiting ? 'block' : 'none';
      const { problem } = waiting ?? {};
      const count =
        waiting &&
        [
          text('Only in this browser yet: {count}', { count: waiting.ids.length }),
          ...(problem ? [text(problem.text, problem.values)] : []),
        ].join('. ');
      setText(onPage, endsWithPage || !count ? text('This text is only on this page until you save it') : count);
      why.style.display = isHere ? 'flex' : 'none';
      setText(why, text('Your scripts are only in this browser'));
      all.style.display = isHere ? 'flex' : 'none';
      setText(words, text('Export all'));
      setState(all, 'aria-disabled', !canExport);
      setText(
        reason,
        text(
          'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep',
        ),
      );
      showReason();
    },
  };
}
