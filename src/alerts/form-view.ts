import { button, FONT, hasTouch } from '../controls/button.ts';
import { choice } from '../controls/choice.ts';
import { setText, shielded } from '../controls/element.ts';
import { field, forFingers } from '../controls/field.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import type { createPressGuard } from '../controls/meant.ts';
import { PriceField } from '../controls/price-field.ts';
import { readPrice, typedPrice } from '../controls/price-text.ts';
import { setState } from '../controls/state.ts';
import { toggle, type Toggle } from '../controls/toggle.ts';
import { ownValue } from '../json.ts';
import { decimalsOf, writtenDecimals } from '../scale/price-labels.ts';
import { symbolName, tickOf, type Board } from './board.ts';
import { PLUS } from '../controls/icons.ts';
import { MINUS } from './icons.ts';
import type { Alert, AlertFields, Crossing } from './types.ts';
import { isSamePrice } from './crossing.ts';
import { isOnStep, nearest } from './values.ts';
import { coverageText, crossingText, priceText } from './words.ts';

/** What somebody edits: an alert that is there, or a new one of the symbol of the chart. */
export interface Draft {
  readonly item: Alert | null;
  readonly symbolId: string;
  readonly fields: AlertFields;
}

export interface FormParts {
  readonly guard: ReturnType<typeof createPressGuard>;
  /** Rejects with the reason for the trader. */
  save(draft: Draft, fields: AlertFields): Promise<unknown>;
  done(): void;
}

export interface FormView {
  readonly element: HTMLElement;
  begin(draft: Draft, board: Board): void;
  refresh(board: Board): void;
  /** Nothing that was typed stays, and an answer that comes later is about nothing. */
  clear(): void;
  focus(): void;
}

const MUTED = 'var(--candlespan-muted-foreground)';

/** Condition, price, message and channels of one alert. Nothing is written before "Save". */
export function formView({ guard, save, done }: FormParts): FormView {
  const element = shielded(null, 'div', {
    display: 'none',
    flexDirection: 'column',
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'auto',
    gap: '12px',
    margin: '0 -4px',
    padding: '0 4px',
  });
  const labelled = (style: Partial<CSSStyleDeclaration> = {}, tag: 'div' | 'label' = 'div') => {
    const row = shielded(element, tag, { display: 'flex', flexDirection: 'column', gap: '4px' });
    const label = shielded(row, 'span', { display: 'block', color: MUTED, fontSize: '12px', lineHeight: '16px' });
    const place = shielded(row, 'div', { display: 'flex', position: 'relative', gap: '4px', ...style });
    return { label, place };
  };
  const condition = labelled();
  const when = choice(condition.place, {}, (value) => {
    when.value = value;
    draw();
  });
  const price = labelled({ alignItems: 'center' });
  // Read out when it changes, and it belongs to the field.
  const reasonId = `alert-price-${Math.random().toString(36).slice(2)}`;
  const reason = shielded(
    element,
    'div',
    { display: 'none', marginTop: '-6px', fontSize: '12px', lineHeight: '16px' },
    { id: reasonId, role: 'status' },
  );
  const message = labelled({}, 'label');
  const words = field(message.place, forFingers(), { maxlength: '200' });
  const channelRow = shielded(element, 'div', { display: 'none', flexDirection: 'column' }, { role: 'group' });
  const coverage = shielded(element, 'div', { display: 'none', color: MUTED, fontSize: '12px', lineHeight: '16px' });
  const problem = shielded(
    element,
    'div',
    { display: 'none', color: 'var(--candlespan-destructive)' },
    { role: 'alert' },
  );
  const foot = shielded(element, 'div', { display: 'flex', justifyContent: 'flex-end', gap: '8px' });
  const cancel = button(foot);
  const submit = button(foot, {}, { main: true, fill: 'primary', color: 'primary-foreground' });
  if (hasTouch()) {
    for (const each of [cancel, submit]) {
      each.style.minHeight = '44px';
    }
  }

  let draft: Draft | null = null;
  let board!: Board;
  let typed = '';
  /** The message as the field shows it. */
  let shownText = '';
  let input: PriceField | null = null;
  let toggles = new Map<string, Toggle>();
  let isSaving = false;
  let failure: string | null = null;

  const tickSize = () => (draft && tickOf(draft.item ?? draft, board)) ?? 0.01;
  // An alert between two steps keeps its digits until somebody types another price.
  const written = (value: number) =>
    typedPrice(value, Math.max(decimalsOf(tickSize()), writtenDecimals(value)), board.words.locale);
  const write = (value: number) => void (typed = written(value));
  /** The price that is typed, or why it cannot be saved. */
  const read = (): { price: number } | { reason: string } => {
    const { text, locale } = board.words;
    const found = readPrice(typed, locale);
    if ('reason' in found) {
      return { reason: text(found.reason.text, found.reason.values) };
    }
    const own = draft?.item?.rule.price;
    // A price with more digits than the field shows is still the same one.
    if (own !== undefined && typed === written(own)) {
      return { price: own };
    }
    if (isOnStep(found.price, tickSize())) {
      return found;
    }
    return {
      reason: text('The nearest price is {price}', {
        price: priceText(nearest(found.price, tickSize()), tickSize(), board.words),
      }),
    };
  };
  const step = (steps: number) => {
    const found = readPrice(typed, board.words.locale);
    const from = 'price' in found ? found.price : (draft?.fields.rule.price ?? 0);
    write(nearest(from + steps * tickSize(), tickSize()));
    draw();
  };

  const draw = () => {
    if (!draft) {
      return;
    }
    const { words: spoken, channels, isHere, last, symbol } = board;
    const { text } = spoken;
    setText(condition.label, text('Condition'));
    const own = draft.fields.rule.when;
    const known = board.available.includes(own) ? board.available : [own, ...board.available];
    when.show({
      name: text('Condition'),
      options: known.map((each) => ({ key: each, label: crossingText(each, spoken) })),
    });
    const found = read();
    setText(price.label, text('Price of {symbol}', { symbol: symbolName(draft.symbolId, board) }));
    input!.show({
      name: text('Price'),
      lower: text('Lower'),
      higher: text('Higher'),
      text: typed,
      isWrong: 'reason' in found,
    });
    const isThere =
      'price' in found && last !== null && isSamePrice(last, found.price, tickSize()) && symbol?.id === draft.symbolId;
    const hint = 'reason' in found ? found.reason : isThere ? text('Already at this price. Waits for a return') : '';
    setText(reason, hint);
    Object.assign(reason.style, {
      display: hint ? 'block' : 'none',
      color: 'reason' in found ? 'var(--candlespan-destructive)' : MUTED,
    });
    setText(message.label, text('Message'));
    words.placeholder = text('Optional');
    channelRow.style.display = toggles.size ? 'flex' : 'none';
    channelRow.setAttribute('aria-label', text('Send to'));
    for (const [name, { control }] of toggles) {
      setText(control.parentElement!.firstElementChild as HTMLElement, String(ownValue(channels, name) ?? name));
    }
    setText(coverage, isHere ? coverageText(spoken) : '');
    coverage.style.display = isHere ? 'block' : 'none';
    setText(problem, failure ?? '');
    problem.style.display = failure ? 'block' : 'none';
    setText(cancel, text('Cancel'));
    setText(submit, isSaving ? text('Saving') : text('Save'));
    const isOff = isSaving || 'reason' in found || !board.canWrite;
    // Not `disabled`: that would take the focus.
    setState(submit, 'aria-disabled', isOff);
  };

  const confirm = () => {
    const found = read();
    if (!draft || isSaving || 'reason' in found || !board.canWrite) {
      return;
    }
    const own = draft;
    isSaving = true;
    failure = null;
    draw();
    const { paused } = own.fields;
    save(own, {
      rule: { kind: 'price', price: found.price, when: when.value as Crossing },
      text: words.value === shownText ? own.fields.text : words.value.trim(),
      paused,
      channels: [...toggles].filter(([, { isOn }]) => isOn).map(([name]) => name),
    }).then(
      () => own === draft && done(),
      (error: Error) => {
        if (own !== draft) {
          return;
        }
        isSaving = false;
        failure = board.words.text(error.message);
        draw();
      },
    );
  };
  cancel.addEventListener('click', (event) => guard.meant(event) && done());
  submit.addEventListener('click', (event) => guard.meant(event) && confirm());
  words.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || isOfInputMethod(event) || event.repeat) {
      return;
    }
    // It would submit a form of the page around the chart.
    event.preventDefault();
    confirm();
  });

  Object.assign(element.style, FONT);
  return {
    element,
    begin(next, now) {
      draft = next;
      board = now;
      isSaving = false;
      failure = null;
      write(next.fields.rule.price);
      // Its keys depend on the price that it begins with.
      input = new PriceField(
        {
          press: guard,
          icons: { lower: MINUS, higher: PLUS },
          type: (value) => ((typed = value), draw()),
          step,
          confirm,
        },
        typed,
      );
      input.elements[1].setAttribute('aria-describedby', reasonId);
      price.place.replaceChildren(...input.elements);
      when.value = next.fields.rule.when;
      // One line: a line break would join two words.
      shownText = words.value = next.fields.text.replace(/\s*[\r\n]+\s*/g, ' ');
      channelRow.replaceChildren();
      toggles = new Map(
        [...new Set([...Object.keys(now.channels), ...next.fields.channels])].map((name) => {
          const row = shielded(channelRow, 'label', {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            minHeight: hasTouch() ? '44px' : '32px',
            cursor: 'pointer',
          });
          shielded(row, 'span', { display: 'block', minWidth: '0', overflowWrap: 'anywhere' });
          const own = toggle(row, {}, () => {});
          own.isOn = next.fields.channels.includes(name);
          return [name, own];
        }),
      );
      draw();
    },
    refresh(now) {
      board = now;
      draw();
    },
    clear() {
      draft = null;
      input = null;
      failure = null;
      typed = shownText = words.value = '';
      toggles = new Map();
      for (const place of [price.place, channelRow]) {
        place.replaceChildren();
      }
      for (const each of [price.label, reason, problem]) {
        setText(each, '');
      }
    },
    focus: () => input?.focus(),
  };
}
