import { shielded } from './element.ts';
import { CHANGED, drawState, type Rest } from './state.ts';

export interface Toggle {
  readonly control: HTMLButtonElement;
  isOn: boolean;
}

/** On or off. The `label` around it is its name, and a press on that turns it too. */
export function toggle(parent: HTMLElement, attributes: Record<string, string>, changed: () => void): Toggle {
  const control = shielded(
    parent,
    'button',
    {
      display: 'block',
      position: 'relative',
      width: '34px',
      height: '20px',
      marginLeft: 'auto',
      padding: '0',
      cursor: 'pointer',
      border: '1px solid transparent',
      borderRadius: '10px',
    },
    { type: 'button', role: 'switch', ...attributes },
  );
  const look: Rest = { main: true };
  const knob = shielded(control, 'span', {
    display: 'block',
    position: 'absolute',
    top: '2px',
    width: '14px',
    height: '14px',
    borderRadius: '7px',
    pointerEvents: 'none',
    // Else forced colors leave it out.
    forcedColorAdjust: 'none',
  });
  let isOn = false;
  const draw = () => {
    control.setAttribute('aria-checked', String(isOn));
    knob.style.left = isOn ? '16px' : '2px';
    knob.style.background = `var(--candlespan-${isOn ? 'primary-foreground' : 'muted-foreground'})`;
    Object.assign(look, isOn ? { border: 'primary', fill: 'primary' } : { border: 'input', fill: 'field' });
    control.dispatchEvent(new Event(CHANGED, { bubbles: true }));
  };
  drawState(control, look);
  draw();
  // A held Enter would turn it again and again.
  control.addEventListener('keydown', (event) => event.key === 'Enter' && event.repeat && event.preventDefault());
  control.addEventListener('click', () => {
    isOn = !isOn;
    draw();
    changed();
  });
  return {
    control,
    get isOn() {
      return isOn;
    },
    set isOn(next) {
      isOn = next;
      draw();
    },
  };
}
