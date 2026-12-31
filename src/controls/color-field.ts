import type { ModuleChart } from '../module-types.ts';
import { button, hasTouch } from './button.ts';
import { openColorPicker } from './color-picker.ts';
import { setText, shielded } from './element.ts';
import { forFingers, swatchOver } from './field.ts';
import { overAll } from './over-all.ts';
import { innerCorner } from './popup.ts';
import type { SmallDialog } from './small-dialog.ts';
import { setState } from './state.ts';

export interface ColorField {
  /** Its `value` is the color. It has the events of an input: `input` with every color on the way, and `change` at the end. */
  readonly element: HTMLButtonElement;
  show(value: string): void;
  /** What is translated: its name, and what it needs for the colors to choose from. */
  speak(name: string, text: ModuleChart['text']): void;
}

/** A color as a circle with its code, or as nothing but the circle. A press opens the colors. `place` has a `position` and nothing else in it. */
export function colorField(
  place: HTMLElement,
  attributes: Record<string, string> = {},
  look: 'code' | 'circle' = 'code',
): ColorField {
  const isCircle = look === 'circle';
  const element = button(
    place,
    { 'aria-haspopup': 'dialog', 'aria-expanded': 'false', ...attributes },
    isCircle ? {} : { border: 'input', fill: 'field' },
  );
  if (isCircle) {
    Object.assign(element.style, { width: '32px', height: '32px', minHeight: '0', padding: '0' });
  } else {
    Object.assign(element.style, {
      width: '100%',
      height: hasTouch() ? '36px' : '28px',
      minHeight: '0',
      padding: '0 0 0 32px',
      justifyContent: 'start',
      borderRadius: innerCorner(),
      fontWeight: '400',
      ...forFingers(),
    });
  }
  const swatch = swatchOver(place);
  Object.assign(
    swatch.style,
    isCircle
      ? { inset: '7px', borderRadius: '50%' }
      : { inset: 'auto', left: '9px', top: 'calc(50% - 8px)', width: '16px', height: '16px', borderRadius: '50%' },
  );
  const code = isCircle ? null : shielded(element, 'span', { display: 'block', pointerEvents: 'none' });

  let name = '';
  let text: ModuleChart['text'];
  let open: SmallDialog | undefined;

  const show = (value: string) => {
    // As an input for a color has it.
    element.value = value.toLowerCase();
    swatch.style.background = element.value;
    if (code) {
      setText(code, element.value);
    }
    element.setAttribute('aria-label', `${name}: ${element.value}`);
  };
  const tell = (type: 'input' | 'change') => element.dispatchEvent(new Event(type, { bubbles: true }));

  element.addEventListener('click', () => {
    if (open) {
      return open.close();
    }
    const isOver = new AbortController();
    const picker = openColorPicker(
      place,
      element,
      { name, value: element.value, text },
      {
        input(color) {
          show(color);
          tell('input');
        },
        done: () => tell('change'),
        close(hadFocus) {
          open = undefined;
          isOver.abort();
          // Also what was typed and not confirmed is on the chart.
          tell('change');
          setState(element, 'aria-expanded', false);
          if (hadFocus) {
            element.focus({ preventScroll: true });
          }
        },
      },
    );
    open = picker;
    overAll(picker.dialog, element, picker.close, isOver.signal);
    setState(element, 'aria-expanded', true);
  });

  return {
    element,
    show,
    speak(next, translate) {
      [name, text] = [next, translate];
      if (isCircle) {
        element.title = name;
      }
      show(element.value);
    },
  };
}
