import { actionButton, type ActionContent } from '../controls/action-button.ts';
import { setKind } from '../controls/capsule.ts';
import { createPressGuard } from '../controls/meant.ts';
import { menuInRow, type MenuButtonContent } from '../controls/menu-button.ts';
import type { MenuItem } from '../controls/menu.ts';
import type { ControlPlace } from '../controls/place.ts';
import { popoverColors } from '../controls/values.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ChartState } from '../types.ts';
import { createBar } from './bar.ts';
import { WARNING } from './chart/changed-prices.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { createFinish } from './finish.ts';
import { groupsOf, type ToolGroup } from './groups.ts';
import { HIDDEN, KEEP, LIST, MAGNET } from './icons.ts';
import type { DrawingSettings } from './attach.ts';
import type { Panels } from './panels.ts';
import { inputsOf } from './stored-list.ts';
import { createToolBar, type BarItem, type ToolBar } from './tool-bar.ts';
import type { AnyTool } from './tools/define.ts';
import type { DrawingsLiveOptions } from './types.ts';

const UNDO = 'M8 5L3.5 9.5L8 14M3.5 9.5H15a5 5 0 0 1 0 10H9';
const REDO = 'M16 5L20.5 9.5L16 14M20.5 9.5H9a5 5 0 0 0 0 10H15';
const PENCIL = 'M4 20l1.2-4.6L16.4 4.2a2 2 0 0 1 2.9 0l.5.5a2 2 0 0 1 0 2.9L8.6 18.8zM14.2 6.4l3.4 3.4';
const MENU = 232;

interface RowButton
  extends Pick<ActionContent, 'label' | 'icon'>, Partial<Pick<ActionContent, 'pressed' | 'disabled'>> {
  /** What it is, whatever its label says. */
  readonly key: string;
  press(): void;
}

type Tools = Required<DrawingsLiveOptions>['available'];

/** The bar beside the chart or the buttons above it, and the bar of the selected drawing. The result shows them as everything is by
 * then. `changed`: there is room for the bar beside the chart now, or none any more. */
export function createControls(
  chart: Pick<ModuleChart<DrawingSettings>, 'addElement' | 'focus' | 'main' | 'text' | 'settings'>,
  drawings: ChartDrawings,
  panels: Panels,
  state: () => Pick<ChartState, 'theme'>,
  changed: () => void,
  finishDrawing: () => void,
): (options: Required<DrawingsLiveOptions>) => void {
  const { addElement, text, settings } = chart;
  let buttons: readonly {
    readonly key: string;
    readonly show: ReturnType<typeof actionButton>['show'];
    remove(): void;
  }[] = [];
  let at: string | undefined; // the row that they are for
  let bar: ReturnType<typeof createBar> | undefined;
  // The bar comes to the place of the button "Finish".
  const guard = createPressGuard();
  let finish: ReturnType<typeof createFinish> | undefined;
  let left: (ToolBar & { hasRoom: boolean; remove(): void }) | null = null;
  const used = new Map<string, string>(); // the last tool of each group, which its button shows

  // The one that is on ends.
  const press = (id: string) =>
    drawings.pick(drawings.state.tool === id ? null : (drawings.toolOf({ tool: id }) ?? null));
  const menu = menuInRow(chart, { width: MENU, phone: true, kind: 'word', pick: press });

  /** In a list of tools. */
  const toolItem = ({ id, name, icon }: AnyTool, tool: string | null): MenuItem => ({
    key: id,
    label: text(name),
    icon,
    choice: { is: 'one', on: id === tool },
  });

  /** The button of a group is the tool of it that was used last, however it was picked. */
  const groupItem = ({ name: group, tools }: ToolGroup, tool: string | null): BarItem => {
    if (group !== null && tools.some(({ id }) => id === tool)) {
      used.set(group, tool!);
    }
    const { id, name, icon } = tools.find(({ id }) => id === used.get(group ?? '')) ?? tools[0]!;
    return {
      key: group === null ? `tool/${id}` : `group/${group}`,
      label: text(name),
      icon,
      pressed: tool === id,
      press: () => press(id),
      ...(group !== null && {
        more: {
          label: text(group),
          items: tools.map((each) => toolItem(each, tool)),
          // The button beside it is there to turn it off.
          pick: (id) => drawings.pick(drawings.toolOf({ tool: id }) ?? null),
        },
      }),
    };
  };

  const menuOf = (tools: Tools): MenuButtonContent => {
    const { tool } = drawings.state;
    const on = tools.find(({ id }) => id === tool);
    const name = text('Draw');
    return {
      name,
      caption: name,
      label: on ? `${name}: ${text(on.name)}` : name,
      icon: on?.icon ?? PENCIL,
      items: groupsOf(tools).flatMap(({ name: group, tools }, i, all) =>
        tools.map((each, at) => ({
          ...toolItem(each, tool),
          ...(group !== null && !at && { heading: text(group) }),
          // Or it would seem to be one of the group before.
          line: group === null && i > 0 && all[i - 1]!.name !== null,
        })),
      ),
    };
  };

  const showButtons = (wanted: readonly RowButton[], place: ControlPlace, row: string) => {
    // Those that stay are not touched: a row that is empty for a moment goes, and that would end a drag on the chart.
    const differs = row === at ? wanted.findIndex(({ key }, i) => key !== buttons[i]?.key) : 0;
    const stay = differs < 0 ? wanted.length : differs;
    for (const { remove } of buttons.slice(stay)) {
      remove();
    }
    buttons = [
      ...buttons.slice(0, stay),
      ...wanted.slice(stay).map(({ key, press }) => {
        const { element, show } = actionButton(press);
        setKind(element, 'icon');
        return { key, show, remove: addElement(place, element) };
      }),
    ];
    at = row;
    wanted.forEach(({ label, icon, pressed, disabled = false }, i) =>
      buttons[i]!.show({ label, icon, iconOnly: Boolean(icon), look: 'quiet', disabled, busy: false, pressed }),
    );
  };

  const addLeft = () => {
    const made = { ...createToolBar(), hasRoom: true, remove: () => {} };
    const measure = () => {
      const hasRoom = made.element.offsetWidth > 0;
      // Without a chart around it nobody has asked for it any more.
      if (left !== made || !made.element.isConnected || hasRoom === made.hasRoom) {
        return;
      }
      made.hasRoom = hasRoom;
      // Or it would be there again together with the bar.
      if (!hasRoom) {
        made.close();
      }
      changed();
    };
    // In the next frame: the row above changes with it, and the browser reports a size that changes while sizes are told as an error.
    const sizes = new ResizeObserver(() => requestAnimationFrame(measure));
    sizes.observe(made.element);
    const remove = addElement('left', made.element);
    made.remove = () => {
      sizes.disconnect();
      made.close();
      remove();
    };
    return made;
  };

  const showLeft = (isWanted: boolean, tools: Tools, hasMagnet: boolean) => {
    if (!isWanted) {
      const gone = left;
      left = null;
      return gone?.remove();
    }
    left ??= addLeft();
    const { tool, canUndo, canRedo, allHidden, drawings: all } = drawings.state;
    const { now, fixed } = settings;
    const toggle = (key: 'magnet' | 'keep', label: string, icon: string): BarItem => ({
      key,
      label,
      icon,
      pressed: now[key],
      disabled: fixed.includes(key),
      press: () => settings.set({ [key]: !settings.now[key] }),
    });
    left.show(
      text('Drawing tools'),
      [
        groupsOf(tools).map((group) => groupItem(group, tool)),
        [
          ...(hasMagnet ? [toggle('magnet', text('Magnet: points take the prices of bars'), MAGNET)] : []),
          toggle('keep', text('Keep the tool on'), KEEP),
          {
            key: 'hide',
            label: text('Hide all'),
            icon: HIDDEN,
            box: 16,
            pressed: allHidden,
            disabled: !all.length && !allHidden,
            press: () => drawings.hideAll(!allHidden),
          },
        ],
        [
          {
            key: 'undo',
            label: text('Undo drawing'),
            icon: UNDO,
            disabled: !canUndo,
            press: () => drawings.go('undo'),
          },
          {
            key: 'redo',
            label: text('Redo drawing'),
            icon: REDO,
            disabled: !canRedo,
            press: () => drawings.go('redo'),
          },
        ],
        [
          {
            key: 'list',
            label: text('List of drawings'),
            icon: LIST,
            pressed: panels.isListOpen,
            press: () => panels.toggleList(),
          },
        ],
      ],
      {
        isFolded: now.folded,
        label: now.folded ? text('Show the drawing tools') : text('Hide the drawing tools'),
        press: () => settings.set({ folded: !settings.now.folded }),
      },
    );
  };

  const rowOf = (tools: Tools): readonly RowButton[] => {
    const { tool, canUndo, canRedo } = drawings.state;
    const ofTools = tools.map(({ id, name, icon }) => ({
      key: id,
      label: text(name),
      icon,
      pressed: tool === id,
      press: () => press(id),
    }));
    const { drawings: all, allHidden } = drawings.state;
    const list = {
      key: 'list',
      label: text('List of drawings'),
      icon: LIST,
      pressed: panels.isListOpen,
      press: () => panels.toggleList(),
    };
    const withList = all.length || allHidden || panels.isListOpen ? [...ofTools, list] : ofTools;
    if (!canUndo && !canRedo) {
      return withList;
    }
    return [
      ...withList,
      { key: 'undo', label: text('Undo drawing'), icon: UNDO, disabled: !canUndo, press: () => drawings.go('undo') },
      { key: 'redo', label: text('Redo drawing'), icon: REDO, disabled: !canRedo, press: () => drawings.go('redo') },
    ];
  };

  return ({ available, controls: isOn, magnet, place: wanted }) => {
    const canChange = isOn && drawings.canChange;
    showLeft(canChange && wanted === 'left', available, magnet);
    const place = wanted === 'left' ? 'end' : wanted;
    const inRow = canChange && !left?.hasRoom;
    // One tool is a button of its own.
    const isMenu = inRow && available.length > 1;
    menu.show(isMenu ? menuOf(available) : null, place);
    showButtons(inRow ? rowOf(isMenu ? [] : available) : [], place, `${place} ${isMenu}`);
    if (canChange && drawings.byHand?.canFinish) {
      (finish ??= createFinish(chart, drawings, guard, finishDrawing)).show();
    } else {
      finish?.hide();
    }
    const { selected } = drawings.state;
    const shown = drawings.state.drawings.find(({ drawing }) => drawing.key === selected);
    const tool = shown && drawings.toolOf(shown.drawing);
    if (!canChange || !tool) {
      return bar?.hide();
    }
    bar ??= createBar(chart, drawings, panels, guard);
    bar.show(shown, tool, inputsOf(tool, shown.drawing.inputs), popoverColors(state().theme).clear(WARNING, 4.5));
  };
}
