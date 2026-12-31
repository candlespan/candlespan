import type { ModuleChart } from '../module-types.ts';
import { button, hasTouch } from './button.ts';
import { readHex, toHex, toHsv } from './color-picker/hsv.ts';
import { shadow, shielded } from './element.ts';
import { field, forFingers } from './field.ts';
import { isOfInputMethod } from './input-method.ts';
import { innerCorner } from './popup.ts';
import { smallDialog, type SmallDialog } from './small-dialog.ts';
import { setState } from './state.ts';

const COLUMNS = 8;
/** One row of grays, and three of the same colors: as on a dark chart, on any, and on a light one. */
const PALETTE = [
  '#ffffff',
  '#d4d4d8',
  '#a1a1aa',
  '#71717a',
  '#52525b',
  '#3f3f46',
  '#27272a',
  '#000000',
  '#f5a39c',
  '#f2b27a',
  '#f0d083',
  '#93d1a8',
  '#86d2cb',
  '#9dc1fb',
  '#cfadf7',
  '#eda2c6',
  '#e0483e',
  '#d9730d',
  '#e0a030',
  '#2f9e5b',
  '#0f9f94',
  '#3b82f6',
  '#a05cf0',
  '#d9468f',
  '#96251d',
  '#8f4a05',
  '#94660f',
  '#1a6338',
  '#08645d',
  '#1e4fa8',
  '#6429a8',
  '#8f215a',
];

const share = (value: number) => Math.max(0, Math.min(1, value));
const within = (value: number, most: number) => Math.max(0, Math.min(most, value));

/**
 * Colors to choose from in a small dialog: a palette, where a press picks and closes, and below it any other color, by hand
 * or by its code. `input` comes with every color on the way, `done` at the end of a drag or when a key goes up. `host` and
 * `close` are as those of `smallDialog`.
 */
export function openColorPicker(
  host: HTMLElement,
  opener: HTMLElement,
  { name, value, text }: { readonly name: string; readonly value: string; readonly text: ModuleChart['text'] },
  on: { input(color: string): void; done(): void; close(hadFocus: boolean): void },
): SmallDialog & { readonly dialog: HTMLElement } {
  let color = value;
  let hsv = toHsv(color);
  const cell = hasTouch() ? 36 : 26;
  const { dialog, close, show } = smallDialog(
    host,
    { zIndex: '3', inset: 'auto', margin: '0', width: `${COLUMNS * cell + 30}px` },
    name,
    on.close,
    [opener],
  );
  // They are about the colors in here, and not about the form around it.
  for (const type of ['input', 'change', 'keydown']) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }

  const palette = shielded(
    dialog,
    'div',
    { display: 'grid', flex: 'none', gridTemplateColumns: `repeat(${COLUMNS}, ${cell}px)` },
    { role: 'group', 'aria-label': text('Colors') },
  );
  const cells = PALETTE.map((each) => {
    const isPicked = each === color;
    const element = button(palette, { 'aria-label': each, 'aria-pressed': String(isPicked), tabindex: '-1' }, {});
    Object.assign(element.style, {
      minHeight: '0',
      width: `${cell}px`,
      height: `${cell}px`,
      padding: '3px',
      borderRadius: innerCorner(),
    });
    shielded(element, 'span', {
      display: 'block',
      width: '100%',
      height: '100%',
      background: each,
      borderRadius: '50%',
      pointerEvents: 'none',
      forcedColorAdjust: 'none',
      // One that is like the ground needs an edge, and the picked one a ring.
      ...shadow(
        `inset 0 0 0 1px rgb(128 128 128 / 0.4)${isPicked ? ', 0 0 0 2px var(--candlespan-popover), 0 0 0 4px var(--candlespan-ring)' : ''}`,
      ),
    });
    element.addEventListener('click', () => {
      close();
      if (each === color) {
        return;
      }
      on.input(each);
      on.done();
    });
    return element;
  });
  let at = Math.max(0, PALETTE.indexOf(color));
  cells[at]!.tabIndex = 0;
  palette.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    if (!cells[at + step]) {
      return;
    }
    cells[at]!.tabIndex = -1;
    cells[(at += step)]!.tabIndex = 0;
    cells[at]!.focus({ preventScroll: true });
  });

  /** A ground with a thumb that a finger, the mouse and the arrows move. `move` has shares of its size, `step` whole numbers. */
  const slider = (
    label: string,
    height: number,
    max: number,
    move: (x: number, y: number) => void,
    step: (x: number, y: number) => void,
  ) => {
    const element = shielded(
      dialog,
      'div',
      {
        display: 'block',
        position: 'relative',
        flex: 'none',
        height: `${height}px`,
        marginTop: '12px',
        borderRadius: innerCorner(),
        cursor: 'pointer',
        touchAction: 'none',
        forcedColorAdjust: 'none',
      },
      { role: 'slider', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(max), tabindex: '0' },
    );
    const thumb = shielded(element, 'span', {
      display: 'block',
      position: 'absolute',
      width: '16px',
      height: '16px',
      margin: '-8px 0 0 -8px',
      border: '2px solid #fff',
      borderRadius: '50%',
      pointerEvents: 'none',
      ...shadow('0 0 0 1px rgb(0 0 0 / 0.5)'),
    });
    const follow = ({ clientX, clientY }: PointerEvent) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      move(share((clientX - left) / width), share((clientY - top) / height));
    };
    element.addEventListener('pointerdown', (event) => {
      if (event.button) {
        return;
      }
      element.setPointerCapture(event.pointerId);
      follow(event);
    });
    element.addEventListener('pointermove', (event) => element.hasPointerCapture(event.pointerId) && follow(event));
    element.addEventListener('lostpointercapture', on.done);
    let isMoving = false; // with a key
    const finishKey = () => {
      if (isMoving) {
        on.done();
      }
      isMoving = false;
    };
    element.addEventListener('keydown', (event) => {
      const by = event.shiftKey ? 10 : 1;
      const way = { ArrowRight: [by, 0], ArrowLeft: [-by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[event.key];
      if (!way) {
        return;
      }
      event.preventDefault();
      // A Mac tells of no key that goes up while Cmd is down.
      if (!event.repeat) {
        finishKey();
      }
      isMoving = true;
      step(way[0]!, way[1]!);
    });
    element.addEventListener('keyup', ({ key }) => key.startsWith('Arrow') && finishKey());
    element.addEventListener('focus', () => (element.style.outline = '2px solid var(--candlespan-ring)'));
    element.addEventListener('blur', () => {
      element.style.outline = 'none';
      finishKey();
    });
    element.style.outlineOffset = '2px';
    return { element, thumb };
  };

  const take = (next: Partial<typeof hsv>) => {
    hsv = { ...hsv, ...next };
    const mixed = toHex(hsv);
    code.value = mixed;
    use(mixed);
  };
  const area = slider(
    text('Saturation and brightness'),
    120,
    100,
    (x, y) => take({ saturation: Math.round(x * 100), brightness: Math.round((1 - y) * 100) }),
    (x, y) => take({ saturation: within(hsv.saturation + x, 100), brightness: within(hsv.brightness + y, 100) }),
  );
  const hues = slider(
    text('Hue'),
    16,
    359,
    (x) => take({ hue: Math.round(x * 359) }),
    (x, y) => take({ hue: within(hsv.hue + x + y, 359) }),
  );
  hues.element.style.background = 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)';
  hues.element.style.borderRadius = '8px';
  hues.thumb.style.top = '50%';

  const line = shielded(dialog, 'label', {
    display: 'grid',
    flex: 'none',
    gridTemplateColumns: 'minmax(0, 1fr) 104px',
    alignItems: 'center',
    gap: '12px',
    marginTop: '12px',
  });
  shielded(line, 'span', {}).textContent = text('Color code');
  const code = field(line, forFingers(), { maxlength: '9', spellcheck: 'false' });
  code.value = color;
  code.addEventListener('input', () => {
    const typed = readHex(code.value);
    setState(code, 'aria-invalid', false);
    // Three digits can be the first half of six.
    if (typed && code.value.replace('#', '').trim().length === 6) {
      hsv = toHsv(typed, hsv);
      use(typed);
    }
  });
  const finish = () => {
    const typed = readHex(code.value);
    setState(code, 'aria-invalid', !typed);
    if (!typed) {
      return false;
    }
    code.value = typed;
    hsv = toHsv(typed, hsv);
    use(typed);
    on.done();
    return true;
  };
  code.addEventListener('change', finish);
  code.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || isOfInputMethod(event)) {
      return;
    }
    // Or it would submit a form of the page.
    event.preventDefault();
    if (finish()) {
      close();
    }
  });

  const draw = () => {
    const { hue, saturation, brightness } = hsv;
    area.element.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hue} 100% 50%))`;
    Object.assign(area.thumb.style, { left: `${saturation}%`, top: `${100 - brightness}%`, background: color });
    Object.assign(hues.thumb.style, { left: `${(hue / 359) * 100}%`, background: `hsl(${hue} 100% 50%)` });
    area.element.setAttribute('aria-valuenow', String(saturation));
    area.element.setAttribute(
      'aria-valuetext',
      text('Saturation {saturation}%, brightness {brightness}%', { saturation, brightness }),
    );
    hues.element.setAttribute('aria-valuenow', String(hue));
  };
  const use = (next: string) => {
    const isNew = next !== color;
    color = next;
    draw();
    if (isNew) {
      on.input(next);
    }
  };
  draw();
  return { ...show(() => cells[at]!), dialog };
}
