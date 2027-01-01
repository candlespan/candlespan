import type { ModuleChart } from '../module-types.ts';
import { hasTouch } from './button.ts';
import { choice } from './choice.ts';
import { colorField } from './color-field.ts';
import { setText, shielded } from './element.ts';
import { field, forFingers } from './field.ts';
import { inPercent, PRICES, type Field } from './inputs.ts';
import { plainSigns, readPrice, type PriceReason } from './price-text.ts';
import { setState } from './state.ts';
import { toggle } from './toggle.ts';
import { writeNumber } from './write-number.ts';

type InputValue = Field['default'];

/** What a trader sets one input with. */
interface Control {
  readonly element: HTMLInputElement | HTMLButtonElement;
  read(): InputValue;
  /** Both numbers that the text can be, where nobody knows which one is meant. */
  doubt?(locale: string | undefined): PriceReason | undefined;
  show(value: InputValue, locale: string | undefined): void;
  speak?(text: ModuleChart['text']): void;
}

/** One input: its label, its control and the place for a reason. */
export interface SettingsField<Input extends Field = Field> {
  readonly name: string;
  readonly input: Input;
  readonly control: Control['element'];
  read(): InputValue; // NaN for a text that is no number
  /** Why `read` may be another number than the trader means, such as 1.5 for "1,500", or null. Not to be taken then. */
  doubt(text: ModuleChart['text'], locale: string | undefined): string | null;
  show(value: InputValue, locale: string | undefined): void;
  speak(text: ModuleChart['text']): void;
  explain(reason: string | undefined): void;
}

type Kind<T extends Field['type']> = Extract<Field, { type: T }>;

const inputModeOf = ({ type, min }: Kind<'number' | 'integer' | 'percent'>) => {
  // The number pad of an iPhone has no minus.
  if (!(min! >= 0)) {
    return 'text';
  }
  return type === 'integer' ? 'numeric' : 'decimal';
};

function colorControl(place: HTMLElement, attributes: Record<string, string>, name: string): Control {
  const { element, show, speak } = colorField(place, attributes);
  return {
    element,
    read: () => element.value,
    show: (value) => show(value as string),
    speak: (text) => speak(text(name), text),
  };
}

function numberField(
  place: HTMLElement,
  attributes: Record<string, string>,
  input: Kind<'number' | 'integer' | 'percent'>,
): Control {
  const isShare = input.type === 'percent';
  const element = field(
    place,
    { fontVariantNumeric: 'tabular-nums', ...forFingers() },
    { ...attributes, type: 'text', inputmode: inputModeOf(input) },
  );
  return {
    element,
    read() {
      const typed = plainSigns(element.value);
      const value = isShare ? typed.replaceAll('%', '') : typed;
      // 1,000 would be taken for 1. This is no whole number, which is the reason to show.
      if (input.type === 'integer' && /[.,]/.test(value)) {
        return 0.5;
      }
      // NaN for what is no number. The keyboard of a phone may have a comma and no point.
      return value.trim() ? Number(value.replace(',', '.')) / (isShare ? 100 : 1) : NaN;
    },
    doubt(locale) {
      // A whole number has a reason of its own.
      const found = input.type !== 'integer' && readPrice(plainSigns(element.value).replace(/[%+]/g, ''), locale);
      return found && 'reason' in found && found.reason.values ? found.reason : undefined;
    },
    show: (value, locale) =>
      void (element.value = isShare
        ? `${writeNumber(inPercent(value as number), locale)}%`
        : writeNumber(value as number, locale)),
  };
}

function textField(place: HTMLElement, attributes: Record<string, string>, { max = 200 }: Kind<'text'>): Control {
  const element = field(place, forFingers(), { ...attributes, type: 'text', maxlength: String(max) });
  return { element, read: () => element.value, show: (value) => void (element.value = value as string) };
}

function choiceField(
  place: HTMLElement,
  attributes: Record<string, string>,
  name: string,
  labels: () => Readonly<Record<string, string>>,
  changed: () => void,
): Control {
  const own = choice(place, attributes, (value) => {
    own.value = value;
    changed();
  });
  return {
    element: own.element,
    read: () => own.value,
    show: (value) => void (own.value = value as string),
    speak: (text) =>
      own.show({
        name: text(name),
        options: Object.entries(labels()).map(([key, label]) => ({ key, label: text(label) })),
        search: { label: text('Search'), nothing: text('Nothing found') },
      }),
  };
}

const labelsOf = ({ options, labels = {} }: Kind<'choice'>) =>
  Object.fromEntries(options.map((each) => [each, (Object.hasOwn(labels, each) ? labels[each] : null) ?? each]));

function controlOf(place: HTMLElement, attributes: Record<string, string>, input: Field, changed: () => void): Control {
  if (input.type === 'switch') {
    const own = toggle(place, attributes, changed);
    return { element: own.control, read: () => own.isOn, show: (value) => void (own.isOn = value === true) };
  }
  if (input.type === 'choice') {
    return choiceField(place, attributes, input.label, () => labelsOf(input), changed);
  }
  if (input.type === 'source') {
    return choiceField(place, attributes, input.label, () => PRICES, changed);
  }
  const made =
    input.type === 'color'
      ? colorControl(place, attributes, input.label)
      : input.type === 'text'
        ? textField(place, attributes, input)
        : numberField(place, attributes, input);
  made.element.addEventListener('input', changed);
  return made;
}

/** `id`: of its reason, another one for each field of the page. */
export function settingsField<Input extends Field>(
  parent: HTMLElement,
  id: string,
  name: string,
  input: Input,
  changed: () => void,
): SettingsField<Input> {
  const box = shielded(parent, 'div', { display: 'block', flex: 'none', padding: '4px 14px' });
  // A choice has words in it, and a switch leaves its room to the label.
  const width =
    input.type === 'choice' || input.type === 'source' || input.type === 'text'
      ? 136
      : input.type === 'switch'
        ? 34
        : input.type === 'color'
          ? 104
          : 92;
  const line = shielded(box, 'label', {
    display: 'grid',
    gridTemplateColumns: `minmax(0, 1fr) ${width}px`,
    alignItems: 'center',
    gap: '12px',
    ...(hasTouch() && { minHeight: '36px' }),
  });
  const caption = shielded(line, 'span', { overflowWrap: 'anywhere' });
  const place = shielded(line, 'span', { display: 'block', position: 'relative' });
  const { element, read, doubt, show, speak } = controlOf(place, { 'aria-describedby': id }, input, changed);
  // Always there: a live region that appears together with its text is not announced.
  const reason = shielded(
    box,
    'div',
    {
      display: 'block',
      fontSize: '12px',
      lineHeight: '16px',
      overflowWrap: 'anywhere',
      color: 'var(--candlespan-surface-destructive)',
    },
    { id, 'aria-live': 'polite' },
  );
  return {
    name,
    input,
    control: element,
    read,
    doubt(text, locale) {
      const reason = doubt?.(locale);
      return reason ? text(reason.text, reason.values) : null;
    },
    show,
    speak(text) {
      setText(caption, text(input.label));
      speak?.(text);
    },
    explain(problem) {
      setText(reason, problem ?? '');
      reason.style.marginTop = problem === undefined ? '0' : '3px';
      setState(element, 'aria-invalid', problem !== undefined);
    },
  };
}
