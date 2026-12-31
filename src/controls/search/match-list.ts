import type { ModuleChart } from '../../module-types.ts';
import { setText, shielded } from '../element.ts';
import { markOpen } from '../open-mark.ts';
import { EDGE, fadeIn, GAP, itemStyle, markItem, popup } from '../popup.ts';
import { spokenText } from '../spoken.ts';
import { partsOf, twinsIn, type ShownMatch } from './matches.ts';

/** Something that is in the chart already. */
export interface Entry {
  readonly key: string;
  readonly label: string;
  readonly color: string;
}

/** Nothing, how the search stands, what it found, or what is there before anybody searches. */
export type Content = 'closed' | 'loading' | 'failed' | readonly ShownMatch[] | { readonly inChart: readonly Entry[] };

const entriesOf = (content: Content) =>
  typeof content === 'object' && 'inChart' in content ? content.inChart : undefined;

const WIDTH = 380; // CSS pixels, if the row has them
const HEIGHT = 320;
const LEAST_HEIGHT = 72; // also where there is less room

const MUTED = { color: 'var(--candlespan-muted-foreground)' };

/** The list under a field, and the attributes that tell a screen reader what belongs to the field. */
export class MatchList {
  private shown: Content = 'closed';
  private isCut = false; // there are more matches than it shows
  private readonly anchor: HTMLElement;
  private readonly field: HTMLElement;
  private readonly text: ModuleChart['text'];
  private readonly name: string;
  private readonly on: { match(match: ShownMatch): void; entry(key: string): void; pressed(): void };
  private readonly element: HTMLElement;
  private readonly status: HTMLElement;
  private readonly message: HTMLElement;
  private readonly box: HTMLElement;
  private readonly more: HTMLElement;
  private readonly resized = new ResizeObserver(() => this.place());
  private readonly id = `candlespan-symbols-${Math.random().toString(36).slice(2)}`;
  private rows: HTMLElement[] = [];
  private picks: (() => void)[] = []; // of the rows
  private highlight = -1;
  private hovered = -1;

  /**
   * `anchor` gets the list, and `field` is the text field in it. `anchor` has no `position`, or a dock that is pushed
   * sideways would cut off the list. `name` is that of the list, a key of the language.
   */
  constructor(anchor: HTMLElement, field: HTMLElement, text: ModuleChart['text'], name: string, on: MatchList['on']) {
    this.anchor = anchor;
    this.field = field;
    this.text = text;
    this.name = name;
    this.on = on;
    this.element = popup(
      anchor,
      // Over the settings of an indicator, as its menu is.
      { zIndex: '2', padding: `${EDGE}px`, overflow: 'hidden' },
      { 'data-part': 'symbol-list' },
    );
    // The status says the same.
    const line = () =>
      shielded(
        this.element,
        'div',
        { ...itemStyle(), ...MUTED, alignItems: 'center', cursor: 'default' },
        { 'aria-hidden': 'true' },
      );
    this.message = line();
    // Without the tabindex the browser makes what scrolls a stop of the Tab key.
    this.box = shielded(
      this.element,
      'div',
      { flexDirection: 'column', overflowY: 'auto', overscrollBehavior: 'contain' },
      { role: 'listbox', id: this.id, tabindex: '-1' },
    );
    this.more = line();
    this.status = spokenText(anchor, { role: 'status' });
    field.setAttribute('aria-controls', this.id);
    // A press must not take the focus from the field, which would close the list.
    this.element.addEventListener('mousedown', (event) => event.preventDefault());
    this.show('closed');
  }

  get content(): Content {
    return this.shown;
  }

  /** Picks what has the highlight. False if nothing has. */
  pick(): boolean {
    const pick = this.picks[this.highlight];
    pick?.();
    return !!pick;
  }

  /**
   * Whatever it shows, nothing is highlighted: nobody has chosen anything in a new list. Only among the entries the
   * highlight stays, while its own is there. `isCut` if there are more matches than those in `content`.
   */
  show(content: Content, isCut = false): void {
    if (this.shown === 'closed' && content !== 'closed') {
      fadeIn(this.element);
      markOpen(this.element);
    }
    const entries = entriesOf(content);
    const chosen = entries && entriesOf(this.shown)?.[this.highlight]?.key;
    const { scrollTop } = this.box;
    this.shown = content;
    this.isCut = isCut;
    this.hovered = -1;
    const matches = typeof content === 'object' && !entries ? (content as readonly ShownMatch[]) : [];
    // Matches that look the same get their symbol and its datafeed, or nobody could tell what is picked.
    const isTwin = twinsIn(matches);
    this.picks = entries
      ? entries.map(
          ({ key }) =>
            () =>
              this.on.entry(key),
        )
      : matches.map((match) => () => this.on.match(match));
    this.rows = entries
      ? entries.map((entry, i) => this.entryRow(entry, i))
      : matches.map((match, i) => this.matchRow(match, i, isTwin(match)));
    this.box.replaceChildren(...this.rows);
    this.setHighlight(chosen === undefined ? -1 : entries!.findIndex(({ key }) => key === chosen));
    this.field.setAttribute('aria-expanded', String(this.rows.length > 0));
    this.box.style.display = this.rows.length ? 'flex' : 'none';
    this.message.style.display = this.rows.length ? 'none' : 'flex';
    this.more.style.display = isCut ? 'flex' : 'none';
    this.element.style.display = content === 'closed' ? 'none' : 'flex';
    this.showTexts();
    const row = this.anchor.parentElement;
    if (content === 'closed' || !row) {
      this.resized.disconnect();
      window.visualViewport?.removeEventListener('resize', this.place);
      return;
    }
    this.place();
    this.resized.observe(row);
    window.visualViewport?.addEventListener('resize', this.place);
    this.box.scrollTop = chosen === undefined ? 0 : scrollTop;
  }

  /** Moves the highlight by one, from the last match to the first and back. */
  move(step: 1 | -1): void {
    const { length } = this.rows;
    if (!length) {
      return;
    }
    const from = this.highlight < 0 && step < 0 ? 0 : this.highlight;
    this.goTo((from + step + length) % length);
  }

  /** Moves the highlight by about what fits into the list, up to its ends. Returns whether there are matches. */
  movePage(step: 1 | -1): boolean {
    const { length } = this.rows;
    if (!length) {
      return false;
    }
    const page = Math.max(1, Math.floor((this.box.clientHeight * length) / this.box.scrollHeight) - 1);
    this.goTo(Math.max(0, Math.min(length - 1, this.highlight + step * page)));
    return true;
  }

  private goTo(index: number): void {
    this.setHighlight(index);
    this.rows[index]!.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  showTexts(): void {
    const { text, status, message, more, box } = this;
    setText(status, this.describe());
    setText(message, this.rows.length ? '' : this.describe());
    setText(more, this.isCut ? this.describe() : '');
    box.setAttribute('aria-label', text(this.name));
  }

  private describe(): string {
    const { shown, text } = this;
    if (shown === 'closed') {
      return '';
    }
    if (shown === 'loading') {
      return text('Loading');
    }
    if (shown === 'failed') {
      return text('Search failed');
    }
    const count = { count: this.rows.length };
    if (entriesOf(shown)) {
      return text('In the chart: {count}', count);
    }
    if (this.isCut) {
      return text('First {count} matches', count);
    }
    return this.rows.length ? text('Matches: {count}', count) : text('No symbols found');
  }

  /** What the server sent is only ever set as text. */
  private matchRow(match: ShownMatch, index: number, isTwin: boolean): HTMLElement {
    const [name, exchange, description] = partsOf(match);
    const [symbol, datafeed] = isTwin ? [match.symbol, match.datafeed] : [];
    // On one line, or on as many as it needs.
    const row = this.createRow(index, { flexWrap: 'wrap', alignItems: 'baseline', alignContent: 'center' });
    // The parts stand next to each other without a space.
    row.setAttribute('aria-label', [name, exchange, description, symbol, datafeed].filter(Boolean).join(', '));
    const add = (content: string | undefined, style: Partial<CSSStyleDeclaration>) => {
      if (content) {
        shielded(row, 'span', { maxWidth: '100%', overflowWrap: 'anywhere', ...style }).append(content);
      }
    };
    add(name, { fontWeight: '500' });
    // To the right of everything else, whatever is there. Its smaller letters must not make the line higher.
    add(exchange, { ...MUTED, order: '1', marginLeft: 'auto', fontSize: '12px', lineHeight: '18px' });
    add(description, { ...MUTED, flex: '0 1 auto' });
    add(symbol, MUTED);
    add(datafeed, MUTED);
    return row;
  }

  private entryRow({ label, color }: Entry, index: number): HTMLElement {
    const row = this.createRow(index, { alignItems: 'center' });
    // Forced colors would hide the color that it is about.
    const look = {
      display: 'block',
      flex: 'none',
      width: '8px',
      height: '8px',
      borderRadius: '2px',
      background: color,
      forcedColorAdjust: 'none',
    };
    shielded(row, 'span', look, { 'aria-hidden': 'true' });
    shielded(row, 'span', { minWidth: '0', overflowWrap: 'anywhere', fontWeight: '500' }).append(label);
    return row;
  }

  private createRow(index: number, style: Partial<CSSStyleDeclaration>): HTMLElement {
    const row = shielded(
      null,
      'div',
      { ...itemStyle(), gap: '0 8px', ...style },
      { role: 'option', id: `${this.id}-${index}` },
    );
    row.addEventListener('click', () => {
      // The page can have changed the list in this very click.
      if (this.rows[index] !== row) {
        return;
      }
      this.picks[index]!();
      this.on.pressed();
    });
    // Only a color. The highlight belongs to the keyboard, or a list that opens under the mouse would choose for Enter.
    const hover = (hovered: number) => {
      this.hovered = hovered;
      this.paint();
    };
    row.addEventListener('pointerenter', () => hover(index));
    row.addEventListener('pointerleave', () => hover(-1));
    return row;
  }

  private setHighlight(index: number): void {
    this.highlight = index;
    const row = this.rows[index];
    if (row) {
      this.field.setAttribute('aria-activedescendant', row.id);
    } else {
      this.field.removeAttribute('aria-activedescendant');
    }
    this.paint();
  }

  private paint(): void {
    this.rows.forEach((row, i) => {
      row.setAttribute('aria-selected', String(i === this.highlight));
      markItem(row, i === this.highlight ? 'next' : i === this.hovered ? 'hovered' : 'none');
    });
  }

  /**
   * Below the field, or above it where the lists open upwards, as from the dock. Inside the chart as far as possible: the
   * page may cut off what is outside, or have another chart there.
   */
  private readonly place = (): void => {
    const { anchor, element } = this;
    // The row or the dock, or what has the `position` in the page. Nothing while it is hidden.
    const row = anchor.offsetParent;
    if (!row) {
      return;
    }
    const own = getComputedStyle(anchor);
    const given = (name: string) => !['', 'auto'].includes(own.getPropertyValue(`--candlespan-popup-${name}`).trim());
    const isUp = given('bottom');
    Object.assign(element.style, { left: '0', top: isUp ? 'auto' : '0', bottom: isUp ? '0' : 'auto' });
    const origin = element.getBoundingClientRect();
    const field = anchor.getBoundingClientRect();
    const around = row.getBoundingClientRect();
    const { offsetTop: top, height } = window.visualViewport ?? { offsetTop: 0, height: window.innerHeight };
    // The page may zoom or scale the chart. The place in the window has that in it, sizes and offsets do not.
    const scale = field.width / anchor.offsetWidth || 1;
    const [inRow, visible, distance] = isUp
      ? [field.top - around.top, field.top - top, origin.bottom - field.top]
      : [around.bottom - field.bottom, top + height - field.bottom, field.bottom - origin.top];
    const start = (field.left - origin.left) / scale;
    const wanted = given('left') ? WIDTH : Math.max(anchor.offsetWidth, Math.min(WIDTH, row.clientWidth - 2 * GAP));
    // The chart begins where the row ends.
    const inChart = `calc(var(--candlespan-height, 100vh) + ${inRow / scale - GAP}px)`;
    Object.assign(element.style, {
      [isUp ? 'bottom' : 'top']: `${distance / scale + 4}px`,
      left: `var(--candlespan-popup-left, ${Math.max(GAP, Math.min(start, row.clientWidth - GAP - wanted))}px)`,
      width: `${wanted}px`,
      maxWidth: 'var(--candlespan-popup-width, none)',
      maxHeight: `clamp(${LEAST_HEIGHT}px, min(${inChart}, ${visible / scale - GAP}px), ${HEIGHT}px)`,
    });
  };
}
