import { button, iconButton, nameButton } from '../controls/button.ts';
import { beCapsule } from '../controls/capsule.ts';
import { colorField } from '../controls/color-field.ts';
import { setText, shielded } from '../controls/element.ts';
import { BIN, DOTS, icon } from '../controls/icons.ts';
import { createPressGuard } from '../controls/meant.ts';
import { menuButton, type MenuButtonContent } from '../controls/menu-button.ts';
import { setState } from '../controls/state.ts';
import { ownValue } from '../json.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { BACK, COPY, EYE_OFF, FRONT, LOCK, SLIDERS, UNLOCKED } from './icons.ts';
import { hideDrawing } from './menu-items.ts';
import type { Panels } from './panels.ts';
import type { ShownDrawing } from './types.ts';
import type { AnyTool, DrawingInput, DrawingInputValues } from './tools/define.ts';
import { undoInside } from './undo-key.ts';

const GAP = 8;
const MENU = 176;

type Text = ModuleChart['text'];
type Change = (value: number | string, gesture?: object) => void;
/** One setting of a drawing. */
interface Control {
  readonly element: HTMLElement;
  show(value: number | string): void;
  destroy(): void;
}

function colorControl(label: () => string, text: Text, change: Change): Control {
  const element = shielded(null, 'span', { display: 'block', position: 'relative', flex: 'none', width: '32px' });
  const color = colorField(element, {}, 'circle');
  let gesture = {};
  color.element.addEventListener('input', () => change(color.element.value, gesture));
  // The trader is done with it: the next color is another step of the undo.
  color.element.addEventListener('change', () => (gesture = {}));
  return {
    element,
    show(value) {
      color.show(String(value));
      color.speak(label(), text);
    },
    destroy() {},
  };
}

/** The first five numbers, and the one that it has. The form has a field for the others. */
function numbersOf(
  { min = 1, max = Infinity }: Extract<DrawingInput, { type: 'integer' }>,
  value: number,
): readonly number[] {
  const first = Array.from({ length: 5 }, (_, i) => min + i).filter((each) => each <= max);
  return first.includes(value) ? first : [...first, value].sort((a, b) => a - b);
}

function menuControl(
  input: Extract<DrawingInput, { type: 'integer' | 'choice' }>,
  text: Text,
  change: Change,
): Control {
  const contentOf = (value: number | string): MenuButtonContent => {
    const name = text(input.label);
    const isNumber = input.type === 'integer';
    const values: readonly (number | string)[] = isNumber ? numbersOf(input, value as number) : input.options;
    const labelOf = (each: number | string) =>
      isNumber
        ? `${each}${input.unit ? ` ${input.unit}` : ''}`
        : text(String(ownValue(input.labels, String(each)) ?? each));
    const iconOf = (each: number | string) =>
      isNumber ? undefined : (ownValue(input.icons, String(each)) as string | undefined);
    return {
      name,
      caption: labelOf(value),
      label: `${name}: ${labelOf(value)}`,
      icon: iconOf(value) ?? '',
      word: !iconOf(value),
      items: values.map((each) => ({
        key: String(each),
        label: labelOf(each),
        icon: iconOf(each),
        choice: { is: 'one', on: each === value },
      })),
    };
  };
  const pick = (key: string) => change(input.type === 'integer' ? Number(key) : key);
  const kind = input.type === 'choice' && input.icons ? 'icon' : 'word';
  const { element, show, destroy } = menuButton({ width: MENU, phone: true, kind, pick }, contentOf(input.default));
  return { element, show: (value) => show(contentOf(value)), destroy };
}

/** What belongs to the selected drawing. It stands at the top and never at the line: there it would jump, and could hide the label of an order. */
export function createBar(
  { main, text }: Pick<ModuleChart, 'main' | 'text'>,
  drawings: ChartDrawings,
  panels: Pick<Panels, 'edit'>,
  here: Pick<ReturnType<typeof createPressGuard>, 'meant'>,
): { show(shown: ShownDrawing, tool: AnyTool, inputs: DrawingInputValues, warning: string): void; hide(): void } {
  const element = shielded(
    null,
    'div',
    {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '2px',
      padding: '3px',
      border: '1px solid var(--candlespan-border)',
      borderRadius: 'calc(var(--candlespan-radius) * 1.375)',
      background: 'var(--candlespan-popover)',
      // `data-scrolls`: a press in it is none on the chart.
    },
    { role: 'group', 'data-part': 'drawing-bar', 'data-scrolls': '' },
  );
  beCapsule(element);
  element.addEventListener('wheel', (event) => event.stopPropagation());
  // The second click of a double click on the button that was here before, "Finish". For the menus too.
  element.addEventListener('click', (event) => here.meant(event) || event.stopPropagation(), { capture: true });
  const name = shielded(element, 'span', {
    display: 'block',
    padding: '0 4px 0 11px',
    fontWeight: '600',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  });
  let key = '';
  let isLocked = false;
  const { meant } = createPressGuard();
  const add = (icon: string, run: () => void) => {
    const button = iconButton(element, icon);
    button.addEventListener('click', (event) => meant(event) && run());
    return button;
  };
  const lock = add(UNLOCKED, () => drawings.change(key, { locked: !drawings.find(key)?.locked }));
  const copy = add(COPY, () => drawings.copy(key));
  const bin = add(BIN, () => drawings.remove(key));
  const actions: Readonly<Record<string, () => void>> = {
    settings: () => panels.edit(key),
    front: () => drawings.moveTo('front', key),
    back: () => drawings.moveTo('back', key),
    hide: () => hideDrawing(drawings, key),
  };
  const contentOfMore = (): MenuButtonContent => ({
    name: text('More'),
    caption: text('More'),
    icon: DOTS,
    items: [
      { key: 'settings', label: text('Settings'), icon: SLIDERS },
      { key: 'front', label: text('Bring to front'), icon: FRONT },
      { key: 'back', label: text('Send to back'), icon: BACK },
      { key: 'hide', label: text('Hide'), icon: EYE_OFF },
    ],
  });
  const more = menuButton(
    { width: MENU, phone: true, kind: 'icon', pick: (action) => actions[action]!() },
    contentOfMore(),
  );
  element.append(more.element);
  // A line of its own below the others, which does not make the bar wider.
  const old = shielded(element, 'div', {
    display: 'none',
    width: '0',
    minWidth: '100%',
    boxSizing: 'border-box',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    margin: '3px 0 0',
    padding: '3px 0 0 11px',
    borderTop: '1px solid var(--candlespan-border)',
  });
  const oldText = shielded(
    old,
    'span',
    { display: 'block', fontSize: '12px', lineHeight: '24px', pointerEvents: 'none' },
    { role: 'status' },
  );
  const keep = button(old, {}, { border: 'input', fill: 'field' });
  Object.assign(keep.style, { flex: 'none', fontSize: '12px' });
  keep.addEventListener('click', (event) => {
    if (!meant(event)) {
      return;
    }
    // It goes away with the focus in it.
    more.element.querySelector('button')?.focus({ preventScroll: true });
    drawings.keepPrices(key);
  });
  undoInside(element, drawings);
  let of: AnyTool | undefined;
  let controls: readonly (readonly [name: string, control: Control])[] = [];
  let takeOff: (() => void) | undefined;

  const createControls = (tool: AnyTool) => {
    for (const [, { element, destroy }] of controls) {
      destroy();
      element.remove();
    }
    const inputs: Readonly<Record<string, DrawingInput>> = tool.inputs;
    controls = Object.entries(inputs).flatMap(([name, input]) => {
      // Only in the form.
      if (input.type === 'text' || input.type === 'numbers') {
        return [];
      }
      const change: Change = (value, gesture) => drawings.change(key, { inputs: { [name]: value } }, gesture);
      return [
        [
          name,
          input.type === 'color'
            ? colorControl(() => text(input.label), text, change)
            : menuControl(input, text, change),
        ] as const,
      ];
    });
    lock.before(...controls.map(([, { element }]) => element));
    of = tool;
  };

  return {
    show({ drawing, prices }, tool, inputs, warning) {
      ({ key } = drawing);
      if (tool !== of) {
        createControls(tool);
      }
      for (const [name, { show }] of controls) {
        show(inputs[name]!);
      }
      setText(name, text(tool.name));
      more.show(contentOfMore());
      nameButton(lock, text('Lock'));
      const { locked = false } = drawing;
      setState(lock, 'aria-pressed', locked);
      if (locked !== isLocked) {
        isLocked = locked;
        lock.replaceChildren();
        icon(lock, isLocked ? LOCK : UNLOCKED, { pointerEvents: 'none' });
      }
      nameButton(copy, text('Copy'));
      nameButton(bin, text('Delete'));
      const isChanged = prices === 'changed';
      // One without a bar of then was made by the page, which has to know its prices.
      const isUnknown = prices === 'unknown' && drawing.lastBar !== undefined;
      old.style.display = isChanged || isUnknown ? 'flex' : 'none';
      oldText.style.color = isChanged ? warning : 'var(--candlespan-muted-foreground)';
      setText(
        oldText,
        isChanged ? text('Prices have changed') : isUnknown ? text('Not checked for changed prices') : '',
      );
      keep.style.display = isChanged ? 'flex' : 'none';
      setText(keep, text('Keep it as it is'));
      element.setAttribute('aria-label', text('Drawing'));
      takeOff ??= main.addElement(element, ({ width, legendHeight }) => {
        element.style.maxWidth = `${width}px`;
        return { x: Math.max(0, (width - element.offsetWidth) / 2), y: legendHeight + GAP };
      });
    },
    hide() {
      more.close();
      takeOff?.();
      takeOff = undefined;
    },
  };
}
