import { button, BUTTON_HEIGHT, BUTTON_RADIUS, hasTouch } from './button.ts';
import { setText, shielded } from './element.ts';
import { field } from './field.ts';
import { isOfInputMethod } from './input-method.ts';
import { smallDialog, type SmallDialog } from './small-dialog.ts';
import { setState } from './state.ts';

/** The texts are translated already. */
export interface ValueFormContent {
  readonly title: string;
  readonly take: string; // on the button
  readonly start: string; // in the field
  readonly attributes: Readonly<Record<string, string>>; // of the field
  readonly hint?: string | undefined; // below it, until there is a reason why its text cannot be taken
}

/**
 * A small dialog with one field and the button that takes it. `host` has no `position`, and `style` is the place of the
 * dialog, by `fromRow`. A press in `host` leaves it open.
 */
export function openValueForm(
  host: HTMLElement,
  style: Partial<CSSStyleDeclaration>,
  { title, take, start, attributes, hint = '' }: ValueFormContent,
  on: {
    /** Why this text cannot be taken. Null: it was, and the form closes. */
    take(text: string): string | null;
    /** Once, before it goes, so that the focus is never nowhere. */
    close(hadFocus: boolean): void;
  },
): SmallDialog {
  const touch = hasTouch();
  const { dialog, id, close, show } = smallDialog(host, style, title, on.close);
  const line = shielded(dialog, 'div', { display: 'flex', flex: 'none', gap: '8px' });
  // Half of the height, as with every button.
  const [height, borderRadius] = touch
    ? ['44px', 'calc(var(--candlespan-radius) * 1.375)']
    : [BUTTON_HEIGHT, BUTTON_RADIUS];
  const input = field(
    line,
    {
      // A date would stand at the top of a block.
      display: 'flex',
      alignItems: 'center',
      flex: '1',
      width: 'auto',
      height,
      padding: '0 13px',
      borderRadius,
      // Below this an iPhone zooms the page in.
      ...(touch && { fontSize: '16px' }),
    },
    { 'aria-labelledby': id, 'aria-describedby': `${id}-reason`, ...attributes },
  );
  input.value = start;
  const taker = button(line);
  Object.assign(taker.style, { minHeight: height, borderRadius });
  taker.textContent = take;
  // Always there: a live region that appears together with its text is not announced.
  const reason = shielded(
    dialog,
    'div',
    { display: 'block', flex: 'none', fontSize: '12px', lineHeight: '16px', overflowWrap: 'anywhere' },
    { id: `${id}-reason`, 'aria-live': 'polite' },
  );

  const say = (text: string) => {
    setText(reason, text || hint);
    reason.style.marginTop = text || hint ? '6px' : '0';
    reason.style.color = `var(--candlespan-${text ? 'surface-destructive' : 'muted-foreground'})`;
    setState(input, 'aria-invalid', text !== '');
  };

  const submit = () => {
    const problem = on.take(input.value);
    if (problem === null) {
      close();
    } else {
      say(problem);
    }
  };
  say('');
  // Whoever types wants another value, and not to add to this one.
  input.addEventListener('focus', () => input.select(), { once: true });
  input.addEventListener('input', () => say(''));
  taker.addEventListener('click', submit);
  dialog.addEventListener('keydown', (event) => {
    const { key, target } = event;
    if (key === 'Enter' && target === input && !isOfInputMethod(event)) {
      // It would submit a form of the page around the chart.
      event.preventDefault();
      // The held one that has opened the form is none for its value.
      if (!event.repeat) {
        submit();
      }
    }
  });

  // With a finger a field would open a keyboard or a picker, over the chart.
  return show(() => (touch ? dialog : input));
}
