/** The custom properties that a control has while nothing happens to it. What is left out is transparent. */
export interface Rest {
  border?: string;
  fill?: string;
  color?: string; // default: the one around it
  main?: boolean; // keeps its fill under the pointer too
}

/** The event of a control whose state is another one now. It bubbles, for a row that shows its buttons only at times. */
export const CHANGED = 'candlespan-state';

const property = (name: string | undefined, missing = 'transparent') => (name ? `var(--candlespan-${name})` : missing);

/**
 * Draws a control from its state: a button that is hovered or whose popup is open, a wrong value, and what was reached
 * with the keyboard. By hand, because rules need a style element, which a strict CSP forbids.
 */
export function drawState(control: HTMLElement, rest: Rest): void {
  const isButton = control.matches('button');
  let [hovered, focused, isThick] = [false, false, false];
  const draw = () => {
    const is = (attribute: string) => control.getAttribute(attribute) === 'true';
    const wrong = is('aria-invalid');
    const isPressed = is('aria-pressed');
    const active = isButton && !rest.main && ((hovered && !is('aria-disabled')) || is('aria-expanded') || isPressed);
    Object.assign(control.style, {
      background: property(active ? 'accent' : rest.fill),
      color: property(active ? 'accent-foreground' : rest.color, 'inherit'),
      borderColor: property(wrong ? 'destructive' : focused ? 'ring' : rest.border),
      opacity: is('aria-disabled') || is('aria-busy') ? '0.5' : rest.main && hovered ? '0.88' : '1',
      // No shadow, which forced colors leave out.
      outline: focused ? `3px solid var(--candlespan-${wrong ? 'destructive-halo' : 'halo'})` : 'none',
    });
    // Forced colors leave out the background, and show every border in the same color.
    const wasThick = isThick;
    isThick = isPressed && matchMedia('(forced-colors: active)').matches;
    if (isThick !== wasThick) {
      control.style.borderWidth = isThick ? '3px' : '1px';
    }
  };
  const on = (type: string, change: () => void) =>
    control.addEventListener(type, () => {
      change();
      draw();
    });
  on('pointerenter', () => (hovered = true));
  on('pointerleave', () => (hovered = false));
  on('focus', () => (focused = control.matches(':focus-visible')));
  on('blur', () => (focused = false));
  on(CHANGED, () => {});
  draw();
}

/** Tells screen readers of a state, and draws the control anew. */
export function setState(
  control: HTMLElement,
  name: 'aria-busy' | 'aria-disabled' | 'aria-expanded' | 'aria-invalid' | 'aria-pressed',
  isOn: boolean,
): void {
  control.setAttribute(name, String(isOn));
  // Not with a MutationObserver: under zone.js each of its callbacks runs Angular's change detection.
  control.dispatchEvent(new Event(CHANGED, { bubbles: true }));
}
