import type { ModuleChart } from '../../module-types.ts';
import { BUTTON_HEIGHT, BUTTON_RADIUS } from '../button.ts';
import { focusedIn, shielded } from '../element.ts';
import { field } from '../field.ts';
import { DOWN, icon, MAGNIFIER } from '../icons.ts';
import { isOfInputMethod } from '../input-method.ts';
import { CHANGED, type Rest } from '../state.ts';
import { Latest } from './latest.ts';
import { MatchList, type Entry } from './match-list.ts';
import { typedOut, type Found, type ShownMatch } from './matches.ts';

export type { Entry } from './match-list.ts';

/** Where the text begins, behind the magnifier. The border of the field is 1 px of it. */
const TEXT_LEFT = 35;
const AS_NAME = { fontSize: '17px', fontWeight: '600', padding: '0 26px 0 7px' };

export interface SearchSettings {
  readonly search: (text: string, signal: AbortSignal) => Promise<unknown>;
  readonly delay: number;
  readonly limit: number;
  readonly placeholder: string; // a key of the language
}

const text = (english: string) => english; // for the test that looks for texts

export const SEARCH_DEFAULTS: Readonly<Omit<SearchSettings, 'search'>> = Object.freeze({
  delay: 250,
  limit: 50,
  placeholder: text('Search symbols'),
});

export interface SearchLook {
  readonly part: string; // `data-part` of the element
  readonly name: string; // of field and list, for a screen reader. A key of the language
  /** While nobody uses it, it is only the name, large and as wide as it is, and looks like what opens a list. */
  readonly asName?: boolean;
}

export interface SearchEvents {
  read(answer: unknown): Found;
  pick(match: ShownMatch): void;
  pickEntry?(key: string): void;
  /**
   * With it, one Escape ends the field, whatever is open or typed. 'away': the focus is in another element. Not when
   * another window has it.
   */
  leave?(how: 'escape' | 'away'): void;
  error(error: unknown): void;
}

/**
 * A text field and a list of matches for what is typed into it. As long as nothing is typed, the list has what is in the
 * chart already.
 */
export class SearchField {
  readonly element: HTMLElement;
  private readonly text: ModuleChart['text'];
  private readonly look: SearchLook;
  private readonly on: SearchEvents;
  private readonly input: HTMLInputElement;
  private readonly placeholder: HTMLElement;
  /** As wide as the name, and seen by nobody: an input has no width of its content. */
  private readonly ruler: HTMLElement;
  private readonly signs: Readonly<Record<'magnifier' | 'chevron', SVGElement>>;
  private readonly drawn: Rest = {};
  private readonly list: MatchList;
  private readonly latest: Latest<Found>;
  private readonly gone = new AbortController(); // ends what listens outside of the element
  private readonly finger = matchMedia('(pointer: coarse)'); // a laptop can become a tablet
  private settings: SearchSettings;
  private entries: readonly Entry[] = [];
  private reason: string | null = null; // why nothing can be typed
  private name = ''; // what stands in it while nobody types
  private typing = false; // the field has a text of the trader, and not the name
  private ending = false; // by an Escape, and what its owner does with the focus then is no news
  private composing = false;
  private brokenOff = false; // the name was written over a composition, and some browsers tell of its end only later
  private pressing = false; // a press outside of it is not over, and what it is on must not move
  private fresh = false; // the name was selected, and no press has come since
  private exact: ShownMatch | undefined; // the match that was typed out
  private entered = false; // Enter came before the answer
  private known = ''; // the text in the field as of the last change

  constructor(text: ModuleChart['text'], settings: SearchSettings, look: SearchLook, on: SearchEvents) {
    this.text = text;
    this.settings = settings;
    this.look = look;
    this.on = on;
    this.element = shielded(
      null,
      'div',
      { display: 'block', flex: '1 1 96px', maxWidth: '176px' },
      { 'data-part': look.part },
    );
    const box = shielded(this.element, 'div', { display: 'block', position: 'relative' });
    this.input = field(
      box,
      // Or its own width would be the least of the name.
      { width: '0', minWidth: '100%', height: BUTTON_HEIGHT, borderRadius: BUTTON_RADIUS },
      {
        role: 'combobox',
        'aria-autocomplete': 'list',
        autocapitalize: 'off',
        autocorrect: 'off',
        spellcheck: 'false',
        enterkeyhint: 'search',
      },
      this.drawn,
    );
    this.ruler = shielded(
      box,
      'span',
      {
        ...AS_NAME,
        display: 'block',
        borderInline: '2px solid transparent',
        height: '0',
        overflow: 'hidden',
        visibility: 'hidden',
        whiteSpace: 'pre',
      },
      { 'aria-hidden': 'true' },
    );
    const middle = {
      position: 'absolute',
      top: '50%',
      transform: 'translateY(-50%)',
      color: 'var(--candlespan-muted-foreground)',
      pointerEvents: 'none',
    };
    this.signs = {
      magnifier: icon(box, MAGNIFIER, { ...middle, left: '12px' }),
      chevron: icon(box, DOWN, { ...middle, right: '6px' }),
    };
    // Not the attribute: its color cannot be set without a style sheet, and the browser's is too pale on a dark chart.
    this.placeholder = shielded(
      box,
      'span',
      {
        ...middle,
        left: `${TEXT_LEFT}px`,
        right: '9px',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
      },
      { 'aria-hidden': 'true' },
    );
    const { finger } = this;
    this.showLook();
    finger.addEventListener('change', () => this.showLook(), { signal: this.gone.signal });
    /** A second press at the same place would else pick the next one, so the list is gone first. */
    const picked = (tell: () => void) => {
      this.settle();
      tell();
    };
    this.list = new MatchList(this.element, this.input, text, look.name, {
      match: (match) => picked(() => on.pick(match)),
      entry: (key) => picked(() => on.pickEntry?.(key)),
      pressed: () => this.showChart(),
    });
    this.latest = new Latest(
      settings.delay,
      async (text, signal) => on.read(await this.settings.search(text, signal)),
      {
        result: (text, { matches, problem }) => {
          const { limit } = this.settings;
          this.exact = typedOut(text, matches);
          this.list.show(matches.slice(0, limit), matches.length > limit);
          if (this.entered) {
            this.pickExact();
          }
          if (problem) {
            on.error(new TypeError(problem));
          }
        },
        error: (_text, error) => {
          this.list.show('failed');
          on.error(error);
        },
      },
    );
    this.listen();
  }

  /**
   * What stands in it while nobody types, '' for nothing. What the trader is typing stays. Writes every text anew, so it is
   * also called for another language.
   */
  rest(name: string): void {
    this.name = name;
    this.showTexts();
    this.follow();
  }

  /** What is in the chart now, also while the list shows it. */
  setEntries(entries: readonly Entry[]): void {
    this.entries = entries;
    if (typeof this.list.content === 'object' && 'inChart' in this.list.content) {
      this.showEntries();
    }
  }

  /**
   * Nothing can be typed, and the field says why, in the language of the chart. What was typed goes. The list of what is in
   * the chart still opens. Null: it can be used again.
   */
  lock(reason: string | null): void {
    if (reason !== null && this.typing) {
      const isOpen = this.list.content !== 'closed';
      this.settle();
      if (isOpen) {
        this.showEntries();
      }
    }
    this.reason = reason;
    // Not `disabled`: focus and keys stay, and no keyboard of a phone opens.
    this.input.readOnly = reason !== null;
    this.showTexts();
  }

  focus(): void {
    this.input.focus();
  }

  /** A new `search` is asked again for an open list, the other options count from the next key on. */
  update(settings: SearchSettings): void {
    const { search } = this.settings;
    this.settings = settings;
    this.showTexts();
    if (this.settings.search !== search && this.list.content !== 'closed') {
      this.search();
    }
  }

  destroy(): void {
    this.gone.abort();
    this.close();
  }

  private listen(): void {
    const { input } = this;
    let pressedIn = false; // the press found the field focused, and the name not just selected
    let still = false; // the next focus must not scroll the page
    let leaving: ReturnType<typeof setTimeout> | undefined;
    const listeners: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void } = {
      input: () => {
        const late = this.brokenOff;
        this.brokenOff = false;
        this.onText(!late);
      },
      compositionstart: () => {
        this.composing = true; // an update from outside would break it off
        this.brokenOff = false;
      },
      compositionend: () => {
        this.composing = false;
        // In Firefox the text can be here before the event that tells of it.
        this.onText(false);
        this.follow();
      },
      focus: () => {
        this.showLook();
        this.selectName();
        if (!still) {
          this.reveal();
        }
        still = false;
        this.openEntries();
      },
      blur: () => {
        // Still the active one: another window has the focus, and the trader may come back.
        still = this.isActive();
        if (still) {
          return;
        }
        this.settle();
        this.showLook();
        if (!this.ending && !this.gone.signal.aborted) {
          this.on.leave?.('away');
        }
      },
      mousedown: () => {
        const active = this.isActive();
        pressedIn = active && !this.fresh;
        still = !active;
      },
      click: () => {
        this.openEntries();
        // The press has put the caret somewhere into the name, but the first key has to replace all of it. Safari puts it
        // there only after the click.
        if (pressedIn) {
          return;
        }
        setTimeout(() => {
          this.selectName();
          this.fresh = false;
        });
      },
    };
    for (const [type, listener] of Object.entries(listeners)) {
      input.addEventListener(type, listener as EventListener);
    }
    // Around both, because `Chart.closeTop` presses Escape in the list.
    this.element.addEventListener('keydown', (event) => this.onKey(event));
    // A finger on the chart does not take the focus. After the event, because in a closed shadow root only the element
    // itself can tell that the press was in it. With a mouse the browser decides, which leaves the focus where it is for the
    // scrollbar of the page or a button that calls focus().
    const press = ({ pointerType }: PointerEvent) => {
      this.pressing = this.isActive();
      if (this.isActive() ? pointerType !== 'mouse' : this.typing) {
        leaving = setTimeout(() => this.goAway());
      }
    };
    // After the click that a press ends with.
    const release = () => {
      if (!this.pressing) {
        return;
      }
      setTimeout(() => {
        this.pressing = false;
        this.showLook();
      });
    };
    const outside = { capture: true, signal: this.gone.signal };
    document.addEventListener('pointerdown', press, outside);
    for (const type of ['pointerup', 'pointercancel']) {
      document.addEventListener(type, release, outside);
    }
    this.element.addEventListener('pointerdown', () => clearTimeout(leaving));
  }

  private goAway(): void {
    this.input.blur();
    // A field that was moved in the page may have lost the focus before, without an event.
    if (this.typing) {
      this.settle();
    }
  }

  /** Safari does not scroll to a field whose text is selected while it gets the focus. The others have done it by now. */
  private reveal(): void {
    const { input } = this;
    const top = () => input.getBoundingClientRect().top;
    const before = top();
    input.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    // In the middle there is room for the list.
    if (top() !== before) {
      input.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  private onKey(event: KeyboardEvent): void {
    if (isOfInputMethod(event)) {
      return;
    }
    const { list } = this;
    this.entered = false;
    if (event.key === 'Enter') {
      // Also without a match: the form around the chart must not be sent.
      event.preventDefault();
      if (list.pick()) {
        return;
      }
      this.entered = list.content === 'loading';
      this.pickExact();
    } else if (event.key === 'Escape') {
      // One that does nothing here may close the dialog around the chart.
      if (!this.on.leave && list.content === 'closed' && !this.typing) {
        return;
      }
      event.preventDefault();
      if (this.on.leave) {
        return this.end();
      }
      if (list.content === 'closed') {
        this.settle();
      } else {
        this.close();
      }
    } else if (/^(Arrow|Page)(Down|Up)$/.test(event.key)) {
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const step = event.key.endsWith('Down') ? 1 : -1;
      if (event.key.startsWith('Page')) {
        // Without matches it scrolls the page, as everywhere.
        if (!list.movePage(step)) {
          return;
        }
      } else if (list.content === 'closed' || list.content === 'failed') {
        // Also for the name of the symbol, which may be on other exchanges too.
        this.search();
      } else {
        list.move(step);
      }
      event.preventDefault();
    }
  }

  private pickExact(): void {
    const { exact } = this;
    if (!exact) {
      return;
    }
    this.settle();
    this.on.pick(exact);
    this.showChart();
  }

  /** After a pick. The keyboard on the screen covers the chart. */
  private showChart(): void {
    if (this.finger.matches) {
      this.input.blur();
    }
  }

  private end(): void {
    // Already now: what `settle` breaks off is code of the page, and can move the focus.
    this.ending = true;
    try {
      this.settle();
      if (!this.gone.signal.aborted) {
        this.on.leave!('escape');
      }
    } finally {
      this.ending = false;
    }
  }

  /** `entered`: also a text that was there already counts, such as the name of the symbol pasted over itself. */
  private onText(entered: boolean): void {
    if (this.input.value === this.known && !(entered && this.list.content === 'closed')) {
      return;
    }
    this.known = this.input.value;
    this.search();
  }

  /** The matches of another text are gone at once, so that nothing in the list can be picked by mistake. */
  private search(): void {
    this.typing = true;
    this.forget();
    const text = this.input.value.trim();
    this.showPlaceholder();
    if (!text) {
      return this.showEntries();
    }
    this.latest.delay = this.settings.delay;
    this.list.show('loading');
    this.latest.ask(text);
  }

  private openEntries(): void {
    if (this.list.content === 'closed' && !this.input.value) {
      this.showEntries();
    }
  }

  private showEntries(): void {
    this.list.show(this.entries.length ? { inChart: this.entries } : 'closed');
    this.latest.cancel();
  }

  /** The list first: a page that hears of the abort can change the search, which asks again for an open list. */
  private close(): void {
    this.forget();
    this.list.show('closed');
    this.latest.cancel();
  }

  private forget(): void {
    this.exact = undefined;
    this.entered = false;
  }

  /** The name, unless the trader has begun with something else. */
  private follow(): void {
    const busy = this.typing || this.composing;
    // A field that was moved in the page can have lost the focus without an event.
    if (busy ? !this.isActive() : this.input.value !== this.name) {
      this.settle();
    }
  }

  /** Back to the name. */
  private settle(): void {
    this.brokenOff ||= this.composing;
    // First: it breaks off an input method, and the events of that can look like typing.
    this.input.value = this.known = this.name;
    this.typing = this.composing = false;
    this.close();
    this.showPlaceholder();
    this.selectName();
  }

  /** So that the next key replaces it. Not without the focus: Safari would take it from where it is. */
  private selectName(): void {
    if (this.typing || !this.isActive()) {
      return;
    }
    this.input.select();
    this.fresh = true;
  }

  private showTexts(): void {
    const { text, reason } = this;
    const name = text(this.look.name);
    this.input.setAttribute('aria-label', reason === null ? name : `${name}, ${reason}`);
    this.placeholder.textContent = reason ?? text(this.settings.placeholder);
    this.list.showTexts();
  }

  private showPlaceholder(): void {
    this.placeholder.style.display = this.input.value ? 'none' : 'block';
    this.showLook();
  }

  private showLook(): void {
    const { drawn, element, input, placeholder, ruler, signs } = this;
    const isName = Boolean(this.look.asName && this.name && !this.typing && !this.isActive() && !this.pressing);
    ruler.textContent = isName ? this.name : '';
    // iOS zooms the page into a focused field with smaller letters.
    const fontSize = this.finger.matches ? '16px' : '13px';
    const asField = { fontSize, fontWeight: 'inherit', padding: `0 13px 0 ${TEXT_LEFT - 1}px`, cursor: 'text' };
    Object.assign(input.style, isName ? { ...AS_NAME, cursor: 'pointer' } : asField);
    placeholder.style.fontSize = fontSize;
    signs.magnifier.style.display = isName ? 'none' : 'block';
    signs.chevron.style.display = isName ? 'block' : 'none';
    // With a basis of its full width the row would break into two lines before the field gives any of it.
    if (this.look.asName) {
      Object.assign(
        element.style,
        isName ? { flex: '0 1 auto', maxWidth: '260px' } : { flex: '1 1 96px', maxWidth: '176px' },
      );
    }
    Object.assign(drawn, isName ? { border: undefined, fill: undefined } : { border: 'input', fill: 'field' });
    input.dispatchEvent(new Event(CHANGED));
  }

  private isActive(): boolean {
    return focusedIn(this.input) === this.input;
  }
}
