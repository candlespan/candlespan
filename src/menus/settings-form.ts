import { hasTouch, iconButton, nameButton, wordButton } from '../controls/button.ts';
import { arrange, focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS } from '../controls/icons.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { reasonInForm, type Field } from '../controls/inputs.ts';
import { settingsField } from '../controls/settings-field.ts';
import type { ModuleChart, ModuleTable } from '../module-types.ts';

const WIDTH = 320;
const SMALL = { fontSize: '12px', lineHeight: '16px', color: 'var(--candlespan-muted-foreground)' };

/** What the form shows of one module. */
export interface Part extends Pick<ModuleTable, 'title' | 'fields'> {
  readonly settings: Pick<ModuleTable['settings'], 'now' | 'from' | 'fixed' | 'set'>;
  /** Of these fields only those are shown. Missing: all of them. */
  shown?(key: string): boolean;
  /** What is worth knowing about a value that fits, translated. */
  note?(key: string): string | null;
}

export interface Section {
  readonly element: HTMLElement;
  /** The values, texts and numbers of now. What somebody is typing stays. */
  show(): void;
}

const capital = (text: string, locale?: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The fields of one module. Nothing has to be confirmed: a choice counts at once, and what is typed with Enter or when the field is left. */
export function settingsSection(
  part: Part,
  chart: Pick<ModuleChart, 'text' | 'reportError'>,
  locale: () => string | undefined,
): Section {
  const { settings, fields } = part;
  const { text, reportError } = chart;
  // Of its own, because several charts can be in one page.
  const id = `candlespan-${Math.random().toString(36).slice(2)}`;
  const element = shielded(
    null,
    'div',
    { display: 'block', outline: 'none' },
    { role: 'group', 'aria-labelledby': id, tabindex: '-1' },
  );
  const heading = shielded(
    element,
    'div',
    { display: 'block', padding: '14px 14px 4px', fontWeight: '600', ...SMALL },
    { id },
  );

  const rows = Object.entries(fields).map(([key, field]) => {
    const row = shielded(element, 'div', {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) auto',
      alignItems: 'start',
      paddingRight: '10px',
    });
    const place = shielded(row, 'div', { display: 'block', minWidth: '0' });
    const isTyped = ['number', 'integer', 'percent', 'text'].includes(field.type);
    let isTyping = false;
    let reason: string | null = null;

    const take = (value: Field['default'] | undefined, doubt: string | null = null) => {
      reason = doubt ?? (value === undefined ? null : reasonInForm(field, value, text));
      isTyping = reason !== null;
      try {
        if (reason === null) {
          settings.set({ [key]: value });
        }
      } catch (error) {
        reportError(error);
      }
      show();
    };
    const line = settingsField(place, `${id}-${key}`, key, field, () => {
      if (!isTyped) {
        return take(line.read());
      }
      isTyping = true;
      reason = null;
      show();
    });
    if (isTyped) {
      const done = () => isTyping && take(line.read(), line.doubt(text, locale()));
      line.control.addEventListener('change', done);
      line.control.addEventListener('keydown', (event) => {
        const pressed = event as KeyboardEvent;
        if (pressed.key !== 'Enter' || isOfInputMethod(pressed)) {
          return;
        }
        // It would submit a form of the page around the chart.
        event.preventDefault();
        done();
      });
    }
    // Always there: a live region that appears together with its text is not announced.
    const note = shielded(
      row,
      'div',
      { display: 'block', gridColumn: '1 / 3', padding: '0 14px', ...SMALL },
      { 'aria-live': 'polite' },
    );
    const reset = wordButton(row, '');
    Object.assign(reset.style, { gridArea: '1 / 2', marginTop: '6px', fontSize: '12px' });
    reset.addEventListener('click', () => {
      // The button is about to go. With a finger a field would open the keyboard.
      (hasTouch() ? element : line.control).focus({ preventScroll: true });
      take(undefined);
    });

    const show = () => {
      const isShown = !settings.fixed.includes(key) && (part.shown?.(key) ?? true);
      row.style.display = isShown ? 'grid' : 'none';
      if (!isShown) {
        return isShown;
      }
      line.speak(text);
      if (!isTyping) {
        line.show(settings.now[key] as Field['default'], locale());
      }
      line.explain(reason ?? undefined);
      setText(note, part.note?.(key) ?? '');
      setText(reset, text('Default'));
      nameButton(reset, `${text('Default')}: ${text(field.label)}`);
      // It keeps its place, so nothing moves when it comes.
      reset.style.visibility = settings.from[key] === 'page' ? 'hidden' : 'visible';
      return isShown;
    };
    return { show };
  });

  return {
    element,
    show() {
      setText(heading, capital(text(part.title), locale()));
      const shown = rows.filter((row) => row.show());
      element.style.display = shown.length ? 'block' : 'none';
    },
  };
}

export interface SettingsPanel {
  readonly element: HTMLElement;
  speak(text: ModuleChart['text']): void;
  /** In this order. One that stays keeps its element, and the focus. */
  setSections(sections: readonly Section[]): void;
  focus(): void;
  hasFocus(): boolean;
}

/** Beside the chart, or below a narrow one, so that every change is seen at once. */
export function settingsPanel(close: () => void): SettingsPanel {
  // With the tabindex a press on its background leaves the focus inside. Safari gives it to no button that is clicked.
  const element = shielded(
    null,
    'section',
    { display: 'block', position: 'relative', width: '100%', fontSize: '13px', lineHeight: '20px', outline: 'none' },
    { 'data-part': 'settings', tabindex: '-1' },
  );
  // Gives the panel its width beside the chart, and what is in it has no say in that.
  shielded(element, 'div', { display: 'block', width: `${WIDTH}px`, maxWidth: '100%', height: '0' });
  const title = shielded(element, 'div', {
    display: 'block',
    padding: '12px 48px 0 14px',
    fontSize: '14px',
    fontWeight: '600',
  });
  const list = shielded(element, 'div', { display: 'block', width: '0', minWidth: '100%', paddingBottom: '12px' });
  // At the end for the Tab key, which should begin with the fields.
  const cross = iconButton(element, CROSS);
  Object.assign(cross.style, { position: 'absolute', top: '8px', right: '8px' });
  cross.addEventListener('click', close);
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isOfInputMethod(event)) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  return {
    element,
    speak(text) {
      setText(title, text('Settings'));
      element.setAttribute('aria-label', text('Settings'));
      nameButton(cross, text('Close'));
    },
    setSections: (sections) =>
      arrange(
        list,
        sections.map((section) => section.element),
      ),
    focus: () => element.focus({ preventScroll: true }),
    hasFocus: () => element.contains(focusedIn(element)),
  };
}
