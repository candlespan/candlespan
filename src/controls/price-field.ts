import { hasTouch, iconButton, nameButton } from './button.ts';
import { field } from './field.ts';
import { isOfInputMethod } from './input-method.ts';
import type { createPressGuard } from './meant.ts';
import { setState } from './state.ts';

export interface PriceFieldParts {
  readonly press: ReturnType<typeof createPressGuard>;
  /** Path data of 24 by 24 for the two buttons. */
  readonly icons: { readonly lower: string; readonly higher: string };
  type(text: string): void;
  /** Down with a number below 0. */
  step(steps: number): void;
  /** With Enter. */
  confirm(): void;
}

/** The texts are translated already. */
export interface PriceFieldContent {
  readonly name: string;
  readonly lower: string;
  readonly higher: string;
  readonly text: string;
  /** The text is no price that can be taken. */
  readonly isWrong: boolean;
}

const KEYS: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 };

/** A field for a price with a button for a step down and one up. It checks nothing itself. Escape is for what it is in. */
export class PriceField {
  /** In this order. They stand in a row of the caller. */
  readonly elements: readonly [HTMLElement, HTMLInputElement, HTMLElement];
  private readonly buttons: readonly [HTMLButtonElement, HTMLButtonElement];

  constructor({ press, icons, type, step, confirm }: PriceFieldParts, start: string) {
    const touch = hasTouch();
    const stepper = (icon: string, steps: number) => {
      const button = iconButton(null, icon, '', 24);
      if (touch) {
        Object.assign(button.style, { width: '44px', height: '44px' });
      }
      button.addEventListener('click', (event) => press.meant(event) && step(steps));
      return button;
    };
    this.buttons = [stepper(icons.lower, -1), stepper(icons.higher, 1)];
    const input = field(
      null,
      {
        flex: '1 1 0',
        width: '88px',
        minWidth: '88px',
        height: touch ? '44px' : '24px',
        padding: '0 8px',
        // The label around it is no text that can be selected.
        userSelect: 'text',
        webkitUserSelect: 'text',
        // Below this an iPhone zooms the page in.
        ...(touch && { fontSize: '16px' }),
      },
      // The keys for numbers have no minus sign on some phones, and below 0 or near it one can be needed.
      { inputmode: /^-|^[0.,]+$/.test(start) ? 'text' : 'decimal', enterkeyhint: 'done' },
    );
    input.value = start;
    input.addEventListener('input', () => type(input.value));
    input.addEventListener('keydown', (event) => {
      const { key, repeat } = event;
      const steps = KEYS[key];
      if (isOfInputMethod(event) || (steps === undefined && key !== 'Enter')) {
        return;
      }
      // Enter would submit a form of the page around the chart, and the arrows would move the cursor.
      event.preventDefault();
      event.stopPropagation();
      if (steps !== undefined) {
        step(steps);
      }
      // The held one that has opened the field is none for its price.
      else if (!repeat) {
        confirm();
      }
    });
    this.elements = [this.buttons[0], input, this.buttons[1]];
  }

  show({ name, lower, higher, text, isWrong }: PriceFieldContent): void {
    const [, input] = this.elements;
    // The same text again would move the cursor.
    if (input.value !== text) {
      input.value = text;
    }
    input.setAttribute('aria-label', name);
    nameButton(this.buttons[0], lower);
    nameButton(this.buttons[1], higher);
    if (input.getAttribute('aria-invalid') !== String(isWrong)) {
      setState(input, 'aria-invalid', isWrong);
    }
  }

  /** Whatever is typed then takes the place of the price. */
  focus(): void {
    const [, input] = this.elements;
    input.focus({ preventScroll: true });
    input.select();
  }
}
