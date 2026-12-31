import { button, BUTTON_RADIUS, hasTouch, iconButton } from '../../controls/button.ts';
import { focusedIn, setText, shielded } from '../../controls/element.ts';
import { field, forFingers } from '../../controls/field.ts';
import { icon } from '../../controls/icons.ts';
import { isOfInputMethod } from '../../controls/input-method.ts';
import { itemStyle, markItem } from '../../controls/popup.ts';
import { setState } from '../../controls/state.ts';

const MUTED = 'var(--candlespan-muted-foreground)';
const SMALL = { fontSize: '12px', lineHeight: '16px' };

interface Pressable {
  /** Tells it from the others of its view, also after a change: the focus stays on it. */
  readonly key: string;
  readonly label: string;
  /** Why nothing happens, below it. The focus can still go there. */
  readonly off?: string | undefined;
  run(): void;
}

/** What a view of the dialog is made of, from top to bottom. All texts are translated. */
export type Piece =
  /** `live`: why something has failed. A screen reader says it, so it is there before its text is. */
  | { readonly is: 'text'; readonly text: string; readonly muted?: boolean; readonly live?: boolean }
  | { readonly is: 'heading'; readonly text: string }
  /** Texts that belong together, each on a line of its own. */
  | { readonly is: 'lines'; readonly name: string; readonly lines: readonly string[] }
  | (Pressable & {
      readonly is: 'row';
      readonly icon?: string | undefined;
      /** The square of `icon`, if it is not 24. */
      readonly box?: 16 | undefined;
      readonly note?: string | undefined;
      /** A word at its end. */
      readonly mark?: string | undefined;
      readonly more?: (Pressable & { readonly icon: string }) | undefined;
    })
  | {
      readonly is: 'field';
      readonly key: string;
      readonly label: string;
      readonly start: string;
      readonly problem: string;
      enter(): void;
    }
  | { readonly is: 'buttons'; readonly buttons: readonly (Pressable & { readonly main?: boolean })[] };

export interface Pieces {
  readonly element: HTMLElement;
  /** `view`: another one begins with new fields. Returns whether something else stands there now. */
  show(view: string, pieces: readonly Piece[]): boolean;
  /** What stands in a field of the view. */
  valueOf(key: string): string;
  /** Gives the focus to this one, or else to the first one that takes it. */
  focus(key?: string): boolean;
}

export function createPieces(meant: (event: MouseEvent) => boolean): Pieces {
  const element = shielded(null, 'div', {
    display: 'flex',
    flexDirection: 'column',
    flex: '0 1 auto',
    minHeight: '0',
    gap: '12px',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    // Room for the frame of what has the focus, and for the rows, which are wider than the texts. Without it all would move sideways.
    margin: '-4px -14px',
    padding: '4px 14px',
  });
  const targets = new Map<string, HTMLElement>();
  /** What a press does now. A drawn button stays while its texts do, and what it is about can have changed. */
  const runs = new Map<string, () => void>();
  const fields = new Map<
    string,
    { readonly box: HTMLElement; readonly input: HTMLInputElement; say(problem: string): void }
  >();
  let shown = '';
  let written = '';
  // One for all, because one that comes together with its text is not announced.
  const live = shielded(
    null,
    'div',
    { display: 'block', flex: 'none', color: 'var(--candlespan-destructive)', overflowWrap: 'anywhere' },
    { 'aria-live': 'polite' },
  );
  const liveText = (text: string) => {
    setText(live, text);
    // No gap for nothing.
    live.style.marginTop = text ? '0' : '-12px';
    return live;
  };

  const pressed = (target: HTMLButtonElement, { key, off }: Pressable) => {
    targets.set(key, target);
    setState(target, 'aria-disabled', off !== undefined);
    target.addEventListener('click', (event) => off === undefined && meant(event) && runs.get(key)?.());
  };

  const drawRow = (piece: Piece & { is: 'row' }): HTMLElement => {
    const { label, icon: path, box = 24, note, off, mark, more } = piece;
    const line = shielded(
      null,
      'div',
      { display: 'flex', flex: 'none', alignItems: 'center', gap: '2px' },
      { role: 'listitem' },
    );
    const row = shielded(
      line,
      'button',
      {
        ...itemStyle(),
        width: 'auto',
        flex: '1',
        minWidth: '0',
        alignItems: 'center',
        gap: '10px',
        border: '0',
        ...(hasTouch() && { minHeight: '48px' }),
      },
      { type: 'button' },
    );
    if (path) {
      icon(row, path, { color: MUTED, pointerEvents: 'none' }, box);
    }
    const words = shielded(row, 'span', { display: 'block', flex: '1', minWidth: '0', pointerEvents: 'none' });
    shielded(words, 'span', { display: 'block', fontWeight: '500', overflowWrap: 'anywhere' }).textContent = label;
    for (const each of [note, off]) {
      if (each) {
        shielded(words, 'span', { ...SMALL, display: 'block', color: MUTED, overflowWrap: 'anywhere' }).textContent =
          each;
      }
    }
    if (mark) {
      const look = {
        ...SMALL,
        display: 'block',
        flex: 'none',
        padding: '1px 8px',
        border: '1px solid var(--candlespan-border)',
        borderRadius: BUTTON_RADIUS,
        color: MUTED,
        pointerEvents: 'none',
      };
      shielded(row, 'span', look).textContent = mark;
    }
    for (const [type, look] of [
      ['pointerenter', 'hovered'],
      ['pointerleave', 'none'],
    ] as const) {
      row.addEventListener(
        type,
        ({ pointerType }) => pointerType !== 'touch' && focusedIn(row) !== row && markItem(row, look),
      );
    }
    row.addEventListener('focus', () => row.matches(':focus-visible') && markItem(row, 'next'));
    row.addEventListener('blur', () => markItem(row, 'none'));
    row.addEventListener('keydown', (event) => event.key === 'Enter' && event.repeat && event.preventDefault());
    pressed(row, piece);
    if (off !== undefined) {
      row.style.opacity = '0.6';
    }
    if (more) {
      const opener = iconButton(line, more.icon, more.label, 24);
      if (hasTouch()) {
        Object.assign(opener.style, { width: '44px', height: '44px' });
      }
      pressed(opener, more);
    }
    return line;
  };

  const drawField = ({ key, label, start }: Piece & { is: 'field' }) => {
    const known = fields.get(key);
    if (known) {
      return known;
    }
    const id = `candlespan-${Math.random().toString(36).slice(2)}`;
    const box = shielded(null, 'label', { display: 'block', flex: 'none' });
    const name = shielded(box, 'span', { ...SMALL, display: 'block', marginBottom: '4px', color: MUTED });
    name.textContent = label;
    const height = hasTouch() ? '44px' : '36px';
    const input = field(
      box,
      { height, padding: '0 13px', borderRadius: BUTTON_RADIUS, ...forFingers() },
      { maxlength: '60', 'aria-describedby': id },
    );
    input.value = start;
    input.addEventListener('focus', () => input.select(), { once: true });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || isOfInputMethod(event)) {
        return;
      }
      // It would submit a form of the page around the chart.
      event.preventDefault();
      if (!event.repeat) {
        runs.get(key)?.();
      }
    });
    // Always there: a live region that appears together with its text is not announced.
    const reason = shielded(
      box,
      'span',
      { ...SMALL, display: 'block', color: 'var(--candlespan-destructive)', overflowWrap: 'anywhere' },
      { id, 'aria-live': 'polite' },
    );
    const made = {
      box,
      input,
      say(problem: string) {
        setText(reason, problem);
        reason.style.marginTop = problem ? '4px' : '0';
        setState(input, 'aria-invalid', problem !== '');
      },
    };
    fields.set(key, made);
    return made;
  };

  const draw = (piece: Piece): HTMLElement => {
    const block = (style: Partial<CSSStyleDeclaration>, text: string, attributes: Record<string, string> = {}) => {
      const made = shielded(
        null,
        'div',
        { display: 'block', flex: 'none', overflowWrap: 'anywhere', ...style },
        attributes,
      );
      made.textContent = text;
      return made;
    };
    if (piece.is === 'text') {
      if (piece.live) {
        return liveText(piece.text);
      }
      return block(piece.muted ? { color: MUTED, fontSize: '13px' } : {}, piece.text);
    }
    if (piece.is === 'heading') {
      return block({ ...SMALL, margin: '2px 0 -8px', color: MUTED }, piece.text, {
        role: 'heading',
        'aria-level': '3',
      });
    }
    if (piece.is === 'lines') {
      const box = shielded(
        null,
        'div',
        {
          display: 'block',
          flex: 'none',
          padding: '8px 12px',
          border: '1px solid var(--candlespan-border)',
          borderRadius: 'var(--candlespan-radius)',
        },
        { role: 'list', 'aria-label': piece.name },
      );
      for (const line of piece.lines) {
        box.append(block({ padding: '2px 0', fontSize: '13px' }, line, { role: 'listitem' }));
      }
      return box;
    }
    if (piece.is === 'row') {
      return drawRow(piece);
    }
    if (piece.is === 'field') {
      const made = drawField(piece);
      made.say(piece.problem);
      targets.set(piece.key, made.input);
      return made.box;
    }
    const line = shielded(null, 'div', {
      display: 'flex',
      flex: 'none',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: '8px',
    });
    for (const each of piece.buttons) {
      const made = button(
        line,
        {},
        each.main ? { fill: 'primary', color: 'primary-foreground', main: true } : undefined,
      );
      made.textContent = each.label;
      if (hasTouch()) {
        Object.assign(made.style, { flex: '1 1 0', minHeight: '44px' });
      }
      pressed(made, each);
    }
    return line;
  };

  const focus = (key?: string) => {
    const target = (key !== undefined && targets.get(key)) || [...targets.values()][0];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    return target !== undefined;
  };

  return {
    element,
    show(view, pieces) {
      runs.clear();
      for (const piece of pieces) {
        if (piece.is === 'field') {
          runs.set(piece.key, piece.enter);
        }
        const more = piece.is === 'row' ? piece.more : undefined;
        const pressables = piece.is === 'row' ? [piece] : piece.is === 'buttons' ? piece.buttons : [];
        for (const { key, run } of more ? [...pressables, more] : pressables) {
          runs.set(key, run);
        }
      }
      const next = JSON.stringify([view, pieces]);
      if (next === written) {
        return false;
      }
      written = next;
      const focused = [...targets].find(([, target]) => target === focusedIn(element))?.[0];
      if (view !== shown) {
        fields.clear();
      }
      shown = view;
      targets.clear();
      const drawn: HTMLElement[] = [];
      for (const [i, piece] of pieces.entries()) {
        const made = draw(piece);
        if (piece.is !== 'row') {
          drawn.push(made);
        } else if (pieces[i - 1]?.is === 'row') {
          drawn.at(-1)!.append(made);
        } else {
          // Under their heading, and as wide as the card.
          const list = shielded(null, 'div', { display: 'block', flex: 'none', margin: '0 -10px' }, { role: 'list' });
          list.append(made);
          drawn.push(list);
        }
      }
      const { scrollTop } = element;
      element.replaceChildren(...drawn);
      element.scrollTop = scrollTop;
      if (focused !== undefined) {
        focus(focused);
      }
      return true;
    },
    valueOf: (key) => fields.get(key)?.input.value ?? '',
    focus,
  };
}
