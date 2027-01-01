import { button, hasTouch, iconButton, nameButton } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS } from '../controls/icons.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { fadeIn, popup } from '../controls/popup.ts';
import { ownValue } from '../json.ts';
import type { ModuleChart } from '../module-types.ts';
import type { Language } from '../types.ts';
import type { ActiveItem } from './active-list.ts';
import { checkInputs, type InputValues } from './define.ts';
import { settingsField } from '../controls/settings-field.ts';
import { writeNumber } from '../controls/write-number.ts';

export const WIDTH = 264;

export interface SettingsForm {
  /** Texts and how numbers are written. What was typed stays. */
  speak(language: Language): void;
  /** What the chart shows now, whoever changed it. */
  setInputs(inputs: InputValues): void;
  /** Why the chart shows no values with its inputs, or null. */
  say(problem: string | null): void;
  focus(): void;
  close(): void;
}

export interface SettingsEvents {
  change(inputs: InputValues): void; // only what the indicator takes
  close(hadFocus: boolean): void; // before the form goes, so that the focus is never nowhere
  report(error: unknown): void;
}

/**
 * A form with a field for each input of an indicator. What is typed is on the chart at once. If it does not fit, the
 * chart goes back to what it had before. A field without a reason shows what the chart has, once nobody types in it.
 */
export function openSettings(
  host: HTMLElement,
  place: Partial<CSSStyleDeclaration>,
  { indicator, inputs }: Omit<ActiveItem, 'key'>,
  text: ModuleChart['text'],
  on: SettingsEvents,
): SettingsForm {
  let current = inputs; // of the chart
  let before = inputs; // the same from when the trader began to type in the field `last`
  let last = '';
  let sent: InputValues | undefined; // by this form, while the chart takes it
  const typed = new Set<string>(); // the fields that show what the trader typed. The others show what the chart has
  let isBroken = false; // the indicator threw when it was asked about these values
  let locale: string | undefined; // that numbers are written in
  let problem: string | null = null; // with what the chart has
  let isClosed = false;

  const touch = hasTouch();
  // Of its own, because several charts can be in one page.
  const id = `candlespan-${Math.random().toString(36).slice(2)}`;
  const dialog = popup(
    host,
    // Firefox does not scroll to a button that can partly be seen. Nearer to the edge than its height, it does.
    { ...place, zIndex: '1', scrollPadding: '40px 0' },
    // So that a press on its background leaves the focus inside. Safari never gives it to a button that is clicked.
    { role: 'dialog', 'aria-labelledby': id, tabindex: '-1' },
  );
  const title = shielded(
    dialog,
    'div',
    {
      display: 'flex',
      alignItems: 'center',
      flex: 'none',
      minHeight: touch ? '44px' : '36px',
      padding: `8px ${touch ? 48 : 40}px 4px 14px`,
      fontWeight: '600',
      overflowWrap: 'anywhere',
    },
    { id },
  );

  const fields = Object.entries(indicator.inputs).map(([name, input], i) =>
    settingsField(dialog, `${id}-${i}`, name, input, () => apply(name)),
  );

  const footer = shielded(dialog, 'div', {
    display: 'flex',
    flex: 'none',
    justifyContent: 'flex-end',
    padding: '10px 14px 12px',
  });
  const resetButton = button(footer);
  // At the end for the Tab key, which should begin with the fields.
  const closeButton = iconButton(dialog, CROSS);
  Object.assign(closeButton.style, { position: 'absolute', top: '8px', right: '8px' });

  const reasonOf: ModuleChart['text'] = (reason, values = {}) =>
    text(reason, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, writeNumber(value, locale)])));

  /** Why the indicator does not take these values, by input, and under '' for a rule between them. */
  const check = (values: InputValues): Record<string, string> => {
    try {
      const checked = checkInputs(indicator, values, reasonOf);
      return 'errors' in checked ? checked.errors : {};
    } catch (cause) {
      if (!isBroken) {
        on.report(cause);
      }
      isBroken = true;
      return { '': text('{module}: error', { module: text(indicator.name) }) };
    }
  };

  /**
   * What the chart should have, and by input why a field is not part of that. It follows from `before` and what the
   * fields say now, so the beginning of a text that does not fit leaves nothing behind.
   */
  const read = (): { next: InputValues; reasons: Record<string, string> } => {
    const values = { ...before };
    for (const field of fields) {
      if (typed.has(field.name)) {
        values[field.name] = field.read();
      }
    }
    let { '': rule, ...reasons } = check(values);
    for (const field of fields) {
      const doubt = typed.has(field.name) ? field.doubt(text, locale) : null;
      if (doubt !== null) {
        reasons[field.name] = doubt;
      }
    }
    for (const name of Object.keys(reasons)) {
      values[name] = before[name]!;
    }
    // It is only asked when every value fits on its own.
    if (Object.keys(reasons).length) {
      rule = check(values)[''];
    }
    if (rule === undefined) {
      isBroken = false;
      return { next: values, reasons };
    }
    // A rule that is broken holds back what was typed earlier, and what was typed now only if it does not fit without that.
    const alone = { ...before, [last]: values[last]! };
    const next = '' in check(alone) ? before : alone;
    for (const name of typed) {
      if (values[name] !== next[name]) {
        reasons[name] = rule;
      }
    }
    return { next, reasons };
  };

  const refresh = () => {
    const { reasons } = read();
    // One about what is in the fields comes first. This one is about all of them, so it stands where something was changed.
    if (problem !== null && !Object.keys(reasons).length) {
      const numbers = fields.filter(({ input }) => input.type !== 'color');
      const at = numbers.find(({ name }) => name === last) ?? numbers[0] ?? fields[0];
      if (at) {
        reasons[at.name] = problem;
      }
    }
    for (const field of fields) {
      if (!typed.has(field.name)) {
        field.show(current[field.name]!, locale);
      }
      field.explain(ownValue(reasons, field.name) as string | undefined);
    }
  };

  /** What was typed is done, except in the field with the focus and in those of `kept`. */
  const settle = (kept: Record<string, string>) => {
    // The page limited what was just sent: a text that is refused later still goes back to what was there before it.
    const began = sent && { ...current, [last]: before[last]! };
    before = began && !Object.keys(check(began)).length ? began : current;
    for (const { name, control } of fields) {
      if (!(name in kept) && focusedIn(control) !== control) {
        typed.delete(name);
      }
    }
    refresh();
  };

  const apply = (name: string) => {
    typed.add(name);
    last = name;
    sent = read().next;
    on.change(sent);
    sent = undefined;
    refresh();
  };

  const reset = () => {
    typed.clear();
    on.change(Object.fromEntries(fields.map(({ name, input }) => [name, input.default])));
    settle({});
  };

  const close = () => {
    if (isClosed) {
      return;
    }
    isClosed = true;
    on.close(dialog.contains(focusedIn(dialog)));
    dialog.remove();
  };

  const focus = () => {
    // On a touch screen a field would open the keyboard, over the chart.
    const first = touch ? undefined : fields[0]?.control;
    (first ?? dialog).focus();
    if (first instanceof HTMLInputElement) {
      first.select();
    }
    // In Safari `select` stops the page on its way to the field.
    dialog.scrollIntoView({ block: 'nearest' });
  };

  resetButton.addEventListener('click', reset);
  closeButton.addEventListener('click', close);
  // A field that is left. Not when the whole window is: then somebody goes on typing later.
  dialog.addEventListener('focusout', () => settle(read().reasons));
  dialog.addEventListener('keydown', (event) => {
    const { key, repeat, target } = event;
    // It would submit a form of the page around the chart, and a held one would press one button after the other.
    if (key === 'Enter' && (repeat || (target as HTMLElement).matches('input[type=text]'))) {
      event.preventDefault();
    }
    if (key !== 'Escape' || isOfInputMethod(event)) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  fadeIn(dialog);

  return {
    speak(language) {
      ({ locale } = language);
      setText(title, text(indicator.name));
      for (const field of fields) {
        field.speak(text);
      }
      setText(resetButton, text('Reset'));
      nameButton(closeButton, text('Close'));
      refresh();
    },
    setInputs(inputs) {
      if (inputs === current) {
        return;
      }
      current = inputs;
      // Somebody else changed it: what is held back here was typed for other values.
      if (fields.some(({ name }) => inputs[name] !== sent?.[name])) {
        settle({});
      }
    },
    say(next) {
      problem = next;
      refresh();
    },
    focus,
    close,
  };
}
