import { hasTouch, iconButton, nameButton, wordButton } from '../controls/button.ts';
import { arrange, element, setText } from '../controls/element.ts';
import { AGAIN, CROSS, PENCIL, SETTINGS, SHOWN } from '../controls/icons.ts';
import type { lateColors } from '../controls/late-color.ts';
import { spokenText } from '../controls/spoken.ts';
import { CHANGED } from '../controls/state.ts';
import type { Layer, LegendRow } from '../module-types.ts';

type Actions = NonNullable<LegendRow['actions']>;
type Action = Actions[number];

/** Without 'hide', which has no button. */
const ICONS: Partial<Record<Action['icon'], string>> = {
  settings: SETTINGS,
  edit: PENCIL,
  show: SHOWN,
  remove: CROSS,
  again: AGAIN,
};

/** One that nobody would look for under the mouse. */
export const isSeen = ({ icon }: Action) => icon === 'again' || icon === 'undo';

/** Of a button under the mouse, in CSS pixels. */
const ICON_WIDTH = 24;

/** `late` is said behind a value that is late. */
export interface RowPaint {
  readonly colors: ReturnType<typeof lateColors>; // of what is late, and of notes
  readonly noteLine: string; // under a quiet note
  readonly text: string; // the color of a value that belongs to no line
  readonly late: string;
}

/** What is drawn in this color, in front of the text. The text itself has to be readable whatever the color is. */
const dash = (color: string): Partial<CSSStyleDeclaration> => ({
  backgroundImage: color && `linear-gradient(${color}, ${color})`,
  ...(color
    ? { backgroundSize: '12px 2px', backgroundPosition: '0 50%', backgroundRepeat: 'no-repeat', paddingLeft: '18px' }
    : { paddingLeft: '' }),
});

const dotted = (color = '') => ({ textDecoration: `underline dotted ${color}`, textUnderlineOffset: '3px' });

interface Value {
  readonly element: HTMLElement;
  color: string;
  late: HTMLElement | null; // for a screen reader only, behind the value
  extra: boolean;
}

interface Button {
  readonly element: HTMLButtonElement;
  action: Action; // the newest: the one from when the button was made belongs to an old frame
}

/** One row of a module in the legend. Its elements stay while the values change, so a focused button keeps the focus. */
export class LegendRowView {
  readonly key: string;
  readonly layer: Layer | undefined;
  readonly element: HTMLElement;
  /** Whether a press is for this button, and not for the one that was there before. */
  private readonly isMeant: (event: MouseEvent) => boolean;
  private readonly name: HTMLElement;
  private readonly valueBox: HTMLElement;
  private readonly values: Value[] = [];
  private note: HTMLElement | null = null;
  private buttons: Button[] = [];
  private readonly buttonBox: HTMLElement;
  private lead: string | undefined; // the color in front of the name, when only one value has one
  private hovered = false;
  private focused = false;
  private held = false; // one of the two
  private onHeld: LegendRow['onHeld'];
  private readonly showsButtons: boolean; // in any case
  private swaps = false;
  private isShort = false;

  /** `inList`: in a list of rows, and not on the chart. */
  constructor(key: string, layer: Layer | undefined, isMeant: (event: MouseEvent) => boolean, inList = false) {
    this.showsButtons = inList || hasTouch();
    this.key = key;
    this.layer = layer;
    this.isMeant = isMeant;
    const line = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 8px' };
    this.element = element(
      null,
      'div',
      // Digits of one width, or the buttons would move with every price.
      { ...line, width: 'fit-content', maxWidth: '100%', overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' },
      { 'data-part': inList ? 'legend-item' : 'legend-row' },
    );
    if (inList) {
      Object.assign(this.element.style, {
        boxSizing: 'border-box',
        width: '100%',
        minHeight: hasTouch() ? '44px' : '34px',
        padding: '0 4px 0 10px',
      });
    }
    this.name = element(this.element, 'span', {
      color: 'var(--candlespan-muted-foreground)',
      ...(inList && { flex: '1' }),
    });
    this.valueBox = element(this.element, 'span', { ...line });
    this.buttonBox = element(this.element, 'span', { display: 'none' });
    const focus = (focused: boolean) => () => {
      this.focused = focused;
      this.showButtons();
    };
    this.element.addEventListener('focusin', focus(true));
    this.element.addEventListener('focusout', focus(false));
    this.element.addEventListener(CHANGED, () => this.showButtons());
  }

  /** Whether it matters where the mouse is. */
  get asksForMouse(): boolean {
    return this.hasButtons || this.onHeld !== undefined || this.hovered;
  }

  private get hasButtons(): boolean {
    return this.buttons.length > 0;
  }

  /** The buttons take the place of the values instead of one behind them, so a row is no wider for them and covers no other one. */
  setSwaps(swaps: boolean): void {
    if (swaps === this.swaps) {
      return;
    }
    this.swaps = swaps;
    this.element.style.position = swaps ? 'relative' : '';
    Object.assign(
      this.buttonBox.style,
      swaps
        ? { position: 'absolute', right: '0', top: '50%', transform: 'translateY(-50%)' }
        : { position: '', right: '', top: '', transform: '' },
    );
    this.showButtons();
  }

  /** Without the values that are extra. */
  setShort(isShort: boolean): void {
    if (isShort === this.isShort) {
      return;
    }
    this.isShort = isShort;
    for (const { element, extra } of this.values) {
      element.style.display = isShort && extra ? 'none' : '';
    }
  }

  /** The button of this action. The row has to have it: undefined while it is only in the list. */
  buttonOf(icon: Action['icon'], label: string): HTMLElement | undefined {
    return this.buttons.find(({ action }) => action.icon === icon && action.label === label)?.element;
  }

  /** Whether `row` takes away the button that has the focus. */
  loses(focused: Element | null, row: LegendRow): boolean {
    const button = this.buttons.find(({ element }) => element === focused);
    return button !== undefined && !this.match(row).includes(button);
  }

  /** Writes only what is different: this runs in every frame. */
  show(row: LegendRow, { colors, noteLine, late: said, text: plain }: RowPaint): void {
    const { label, values, note, actions = [] } = row;
    this.onHeld = row.onHeld;
    setText(this.name, label);
    // One that cannot be read would leave the color of what stood here before.
    const isPlain = (color: string) => color === plain || color === 'currentColor' || !CSS.supports('color', color);
    const painted = values.flatMap(({ color, late }) => (isPlain(color) ? [] : late ? colors.late(color) : color));
    const [lead] = painted.length === 1 ? painted : [];
    if (this.lead !== lead) {
      Object.assign(this.name.style, dash((this.lead = lead) ?? ''));
    }
    while (this.values.length > values.length) {
      const { element, late } = this.values.pop()!;
      element.remove();
      late?.remove();
    }
    values.forEach(({ text, color: own, late, extra = false }, i) => {
      const value = (this.values[i] ??= {
        element: element(this.valueBox, 'span', { color: 'var(--candlespan-text)', fontWeight: '600' }),
        color: '',
        late: null,
        extra: false,
      });
      setText(value.element, text);
      if (value.extra !== extra) {
        value.extra = extra;
        value.element.style.display = this.isShort && extra ? 'none' : '';
      }
      if (Boolean(value.late) !== Boolean(late)) {
        value.late?.remove();
        value.late = late ? spokenText(null, {}) : null;
        if (value.late) {
          value.element.after(value.late);
        }
        Object.assign(value.element.style, late ? dotted() : { textDecoration: '', textUnderlineOffset: '' });
      }
      if (value.late) {
        setText(value.late, said);
      }
      const color = lead !== undefined || isPlain(own) ? '' : late ? colors.late(own) : own;
      if (value.color === color) {
        return;
      }
      value.color = color;
      Object.assign(value.element.style, dash(color));
    });
    this.showNote(note, colors, noteLine);
    const known = this.match(row);
    this.buttons = actions.map((action, i) => Object.assign(known[i] ?? this.createButton(action), { action }));
    for (const { element, action } of this.buttons) {
      (action.icon === 'undo' ? setText : nameButton)(element, action.label);
    }
    arrange(
      this.buttonBox,
      this.buttons.map((button) => button.element),
    );
    // Not every browser tells that a button that was moved has lost the focus.
    this.focused &&= this.element.matches(':focus-within');
    this.showButtons();
  }

  private showNote(note: LegendRow['note'], colors: RowPaint['colors'], line: string): void {
    if (!note) {
      this.note?.remove();
      this.note = null;
      return;
    }
    if (!this.note) {
      this.buttonBox.before((this.note = element(null, 'span', {}, { 'data-part': 'legend-note' })));
    }
    setText(this.note, note.text);
    const isError = note.kind === 'error';
    Object.assign(this.note.style, {
      color: colors[note.kind],
      ...dotted(line),
      ...(isError && { textDecoration: '' }),
    });
  }

  hover(hovered: boolean): void {
    if (hovered === this.hovered) {
      return;
    }
    this.hovered = hovered;
    this.showButtons();
  }

  /** The mouse does not leave what is taken off the page, and the row may come back when it is somewhere else. */
  forgetMouse(): void {
    this.hover(false);
    for (const { element } of this.buttons) {
      element.dispatchEvent(new Event('pointerleave'));
    }
  }

  /** The button of each action. One with the focus must not become another one, or Enter would run what nobody chose. */
  private match({ actions = [] }: LegendRow): (Button | undefined)[] {
    const left = [...this.buttons];
    const take = (fits: (action: Action) => boolean) => {
      const known = left.findIndex(({ action }) => fits(action));
      return known < 0 ? undefined : left.splice(known, 1)[0];
    };
    const same = actions.map(({ icon, label }) => take((action) => action.icon === icon && action.label === label));
    // The row is still about the same thing, and only the text of the button is another one.
    return same.map((button, i) => button ?? take(({ icon }) => icon === actions[i]!.icon));
  }

  private createButton(action: Action): Button {
    const { icon, label } = action;
    const button = icon === 'undo' ? wordButton(null, label) : iconButton(null, ICONS[icon]!, label);
    button.dataset.part = 'legend-action';
    const created: Button = { element: button, action };
    button.addEventListener('click', (event) => {
      if (this.isMeant(event)) {
        created.action.run(button);
      }
    });
    return created;
  }

  /**
   * Also while a popup of one of them is open, to show which row that is about. Hidden ones keep their place and can be
   * reached with Tab, but a press goes to the chart.
   */
  private showButtons(): void {
    const held = this.hovered || this.focused;
    if (held !== this.held) {
      this.onHeld?.((this.held = held));
    }
    const isOpen = this.buttons.some(({ element }) => element.getAttribute('aria-expanded') === 'true');
    const isAlways = this.buttons.some(({ action }) => isSeen(action));
    const visible = this.hovered || this.focused || this.showsButtons || isOpen || isAlways;
    Object.assign(this.buttonBox.style, {
      display: this.hasButtons ? 'flex' : 'none',
      opacity: visible ? '1' : '0',
      pointerEvents: visible ? 'auto' : 'none',
    });
    const swaps = this.swaps && this.hasButtons;
    this.valueBox.style.minWidth = swaps ? `${this.buttons.length * ICON_WIDTH}px` : '';
    // Whole, because a number that has lost some digits can be read as another one. A screen reader still has them.
    for (const part of [this.valueBox, this.note]) {
      if (part) {
        part.style.opacity = swaps && visible ? '0' : '';
      }
    }
  }
}
