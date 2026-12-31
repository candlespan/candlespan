import { actionButton } from '../controls/action-button.ts';
import { BUTTON_RADIUS } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { PLUS } from '../controls/icons.ts';
import { watchNarrow } from '../controls/narrow.ts';
import { boxedSearch, type BoxedSearch } from '../controls/search/boxed.ts';
import {
  SEARCH_DEFAULTS,
  SearchField,
  type Entry,
  type SearchEvents,
  type SearchSettings,
} from '../controls/search/field.ts';
import type { Found, ShownMatch } from '../controls/search/matches.ts';
import { spokenText } from '../controls/spoken.ts';
import { pageOpener, type Surface } from '../controls/surface.ts';
import type { ModuleChart } from '../module-types.ts';

const text = (english: string) => english; // for the test that looks for texts
const LOOK = { part: 'compare-search', name: text('Add a symbol to compare') };

export interface FieldContent {
  readonly search: SearchSettings['search'];
  /** What is compared, in its order. Asked again when the field opens: a name can have come. */
  entries(): readonly Entry[];
  /** Why no other one can be added, or null. */
  readonly full: string | null;
  /** False: only your page opens the field. */
  readonly hasButton: boolean;
}

export interface FieldEvents {
  read(answer: unknown): Found;
  /** What a screen reader hears then. */
  add(match: ShownMatch): string;
  remove(key: string): void;
}

export interface CompareField extends Surface {
  /** After every change of the content or the language. Null takes it off the chart, and nothing opens then. */
  show(content: FieldContent | null): void;
  /** For a screen reader. */
  say(text: string): void;
}

/** A button in the row above the chart that turns into a search field while it is used. */
export function compareField(chart: ModuleChart, on: FieldEvents): CompareField {
  const { text } = chart;
  const openerOf = pageOpener(chart);
  let shown: FieldContent | undefined;
  let inRow: ReturnType<typeof create> | undefined;
  let boxed: BoxedSearch | undefined;

  const settingsOf = (content: FieldContent) => ({ ...SEARCH_DEFAULTS, search: content.search });
  const fill = (field: SearchField, content: FieldContent) => {
    field.setEntries(content.entries());
    field.lock(content.full);
    field.rest(''); // writes the texts of another language
  };
  const fieldOf = (
    content: FieldContent,
    leave: SearchEvents['leave'],
    say: (said: string) => void,
    picked = () => {},
  ) =>
    new SearchField(text, settingsOf(content), LOOK, {
      read: on.read,
      pick(match) {
        say(on.add(match));
        picked();
      },
      pickEntry(key) {
        on.remove(key);
        picked();
      },
      leave,
      error: chart.reportError,
    });
  const speakIn = (news: HTMLElement) => (said: string) => {
    // Empty until the next frame, or the same one again would not be announced.
    setText(news, '');
    requestAnimationFrame(() => setText(news, said));
  };

  const create = (first: FieldContent) => {
    let content = first;
    let field: SearchField | undefined;
    let back = () => {}; // the focus, to where it was
    let narrow = false;
    const root = shielded(null, 'div', { display: 'block' }, { 'data-part': 'compare' });
    const toButton = () => opener.element.focus({ preventScroll: true });
    const opener = actionButton(() => open(toButton));
    const news = spokenText(root, { 'aria-live': 'polite' });
    root.prepend(opener.element);

    const say = speakIn(news);
    const place = () => {
      const { style } = opener.element;
      const isOver = field && narrow;
      // In a narrow row the field lies over the whole of it, and the button keeps its place: so the chart does not jump.
      style.display = field && !narrow ? 'none' : 'flex';
      style.visibility = isOver ? 'hidden' : 'inherit';
      Object.assign(
        root.style,
        field && !narrow ? { flex: '1 1 96px', maxWidth: '176px' } : { flex: 'none', maxWidth: '' },
      );
      if (!field) {
        return;
      }
      const over = {
        position: 'absolute',
        left: '8px',
        right: '8px',
        top: `${opener.element.offsetTop}px`,
        maxWidth: '',
        zIndex: '2',
      };
      const look = { background: 'var(--candlespan-popover)', borderRadius: BUTTON_RADIUS };
      const inRow = { position: 'static', maxWidth: '176px', zIndex: '', background: '', borderRadius: '' };
      Object.assign(field.element.style, isOver ? { ...over, ...look } : inRow);
    };
    const draw = () => {
      opener.show({ label: text('Compare'), icon: PLUS, iconOnly: true, look: 'quiet', disabled: false, busy: false });
      if (field) {
        fill(field, content);
      }
    };
    const close = (how?: 'escape' | 'away') => {
      const old = field;
      if (!old) {
        return;
      }
      field = undefined;
      place();
      if (how === 'escape') {
        back();
      }
      old.destroy();
      old.element.remove();
    };
    /** In a wide row the field is ready for the next one. In a narrow one it covers the other controls. */
    const picked = () => {
      if (narrow) {
        close('escape');
      }
    };
    const open = (focus: () => void) => {
      back = focus;
      field = fieldOf(content, close, say, picked);
      root.append(field.element);
      place();
      draw();
      // In the same task as the press, or a phone opens no keyboard.
      field.focus();
    };

    draw();
    const unwatch = watchNarrow(root, (isNarrow) => {
      narrow = isNarrow;
      place();
      draw();
    });
    const takeOff = chart.addElement('top', root);
    return {
      root,
      say,
      close,
      get field() {
        return field;
      },
      open(focus: () => void) {
        if (field) {
          field.focus();
        } else {
          open(focus);
        }
      },
      show(next: FieldContent) {
        content = next;
        draw();
        field?.update(settingsOf(content));
      },
      end() {
        // First: the chart takes the focus from what goes.
        takeOff();
        // Not when the module itself leaves: then the chart takes the row away later than the field goes.
        if (root.contains(focusedIn(root))) {
          chart.focus();
        }
        unwatch();
        close();
      },
    };
  };

  return {
    show(content) {
      shown = content ?? undefined;
      if (!content) {
        boxed?.close();
      } else if (boxed) {
        fill(boxed.field, content);
        boxed.field.update(settingsOf(content));
      }
      if (content?.hasButton && inRow) {
        return inRow.show(content);
      }
      const old = inRow;
      inRow = content?.hasButton ? create(content) : undefined;
      old?.end();
    },
    say(said) {
      if (boxed) {
        speakIn(boxed.news)(said);
      } else {
        inRow?.say(said);
      }
    },
    get isOpen() {
      return !!(boxed ?? inRow?.field);
    },
    open(at) {
      const row = inRow;
      const opener = openerOf(at, row && { host: row.root, place: () => ({}), focus: () => {} });
      if (!shown) {
        return;
      }
      const content = shown;
      boxed?.close();
      if (row && opener.host === row.root) {
        return row.open(opener.focus);
      }
      row?.close();
      boxed = boxedSearch(
        opener,
        (leave) => fieldOf(content, leave, (said) => boxed && speakIn(boxed.news)(said)),
        () => (boxed = undefined),
      );
      fill(boxed.field, content);
    },
    close() {
      if (boxed) {
        boxed.close();
      } else if (inRow?.field) {
        inRow.close(inRow.field.element.contains(focusedIn(inRow.root)) ? 'escape' : 'away');
      }
    },
  };
}
