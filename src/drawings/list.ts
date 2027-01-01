import { button, iconButton, nameButton } from '../controls/button.ts';
import { arrange, focusedIn, setText, shielded } from '../controls/element.ts';
import { BIN, icon } from '../controls/icons.ts';
import { createPressGuard } from '../controls/meant.ts';
import { setState } from '../controls/state.ts';
import { popoverColors } from '../controls/values.ts';
import { isInterval } from '../interval.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ChartState } from '../types.ts';
import { WARNING } from './chart/changed-prices.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { timeOfPoint } from './chart/words.ts';
import { goToDrawing } from './go-to.ts';
import { HIDDEN, LOCK, SHOWN, UNLOCKED } from './icons.ts';
import { openPanel } from './panel.ts';
import { isLonger } from './starts.ts';
import { ofOwnTimes, timeOf, type AnyTool } from './tools/define.ts';
import type { ShownDrawing } from './types.ts';
import { undoInside } from './undo-key.ts';

export interface DrawingList {
  show(): void;
  close(): void;
}

interface Row {
  readonly element: HTMLElement;
  show(item: ShownDrawing): void;
}

const MUTED = { fontSize: '12px', lineHeight: '16px', fontWeight: '400', color: 'var(--candlespan-muted-foreground)' };

/** Of more than three only the first and the last one, so that a row stays short. */
const few = <T>(each: readonly T[]): readonly T[] => (each.length > 3 ? [each[0]!, each.at(-1)!] : each);

/** All drawings of the symbol, also those that are hidden or out of the picture. `isMissing`: its start is older than all bars that are loaded. */
export function openList(
  { main, text, show: showPlace }: Pick<ModuleChart, 'main' | 'text' | 'show'>,
  drawings: ChartDrawings,
  state: () => Pick<ChartState, 'timezone' | 'language' | 'info' | 'symbol' | 'theme'>,
  isMissing: (key: string) => boolean,
  closed: (hadFocus: boolean) => void,
): DrawingList {
  const title = () => text('Drawings of {symbol}', { symbol: state().info?.name ?? state().symbol });
  const panel = openPanel({ main, text }, 'drawing-list', title(), closed, 344);
  undoInside(panel.root, drawings);
  // The rows go up when one above them is deleted: the second tap of a double tap would delete the next one.
  const { meant } = createPressGuard();
  const press = (element: HTMLElement, run: () => void) =>
    element.addEventListener('click', (event) => meant(event) && run());
  const list = shielded(panel.body, 'div', { display: 'block', padding: '0 5px' }, { role: 'list' });
  const none = shielded(panel.body, 'div', { display: 'block', padding: '4px 14px 12px', ...MUTED });
  none.textContent = text('No drawings');
  const foot = shielded(panel.body, 'div', {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 14px 12px',
    position: 'sticky',
    bottom: '0',
    background: 'var(--candlespan-popover)', // the rows go below it
  });
  const rows = new Map<string, Row>();

  const places = ({ drawing: { points } }: ShownDrawing, tool: AnyTool) => {
    const { timezone, language } = state();
    const write = (each: ShownDrawing['drawing']['points'][number]) => {
      const isGuess = drawings.scene?.places.indexOf(each.time, each.interval)?.approximate ?? false;
      return timeOfPoint(each, isGuess, timezone ?? 'UTC', language.locale, 'needed');
    };
    return few(ofOwnTimes(points, tool)).map(write).join(' – ');
  };

  const createRow = (key: string): Row => {
    const element = shielded(
      null,
      'div',
      { display: 'flex', alignItems: 'center', gap: '2px', borderRadius: 'var(--candlespan-radius)' },
      { role: 'listitem' },
    );
    const picker = button(element, {}, {});
    Object.assign(picker.style, {
      flex: '1 1 0',
      minWidth: '0',
      justifyContent: 'flex-start',
      gap: '9px',
      padding: '6px 9px',
      textAlign: 'left',
      borderRadius: 'var(--candlespan-radius)',
    });
    press(picker, () => {
      drawings.select(key, true);
      void goToDrawing({ show: showPlace }, drawings, key);
      // On a phone nobody would see it behind the list.
      if (2 * panel.root.offsetWidth > (drawings.scene?.frame.width ?? 0)) {
        panel.close();
      }
    });
    const icons = (
      [
        ['hidden', SHOWN, HIDDEN],
        ['locked', UNLOCKED, LOCK],
      ] as const
    ).map(([name, ...paths]) => {
      const toggle = iconButton(element, paths[0]);
      press(toggle, () => drawings.change(key, { [name]: !drawings.find(key)?.[name] }));
      let wasOn = false;
      const set = (isOn: boolean) => {
        setState(toggle, 'aria-pressed', isOn);
        if (isOn === wasOn) {
          return;
        }
        wasOn = isOn;
        toggle.replaceChildren();
        icon(toggle, paths[Number(isOn)]!, { pointerEvents: 'none' });
      };
      return { name, toggle, set };
    });
    const bin = iconButton(element, BIN);
    press(bin, () => drawings.remove(key));
    const words = shielded(null, 'span', {
      display: 'block',
      minWidth: '0',
      overflowWrap: 'anywhere',
      pointerEvents: 'none',
    });
    const [title, ...details] = [{ fontWeight: '500' }, MUTED, MUTED, MUTED].map((look) =>
      shielded(words, 'span', { display: 'block', ...look }),
    ) as [HTMLElement, ...HTMLElement[]];
    let drawnIcon: string | undefined;
    let drawn: SVGElement | undefined;
    return {
      element,
      show(item) {
        const { drawing, name, prices: pricesNow } = item;
        const isChanged = pricesNow === 'changed';
        const tool = drawings.toolOf(drawing)!;
        if (drawnIcon !== tool.icon || !words.isConnected) {
          picker.replaceChildren();
          drawn = tool.icon ? icon(picker, tool.icon, { pointerEvents: 'none' }, 24) : undefined;
          picker.append(words);
          drawnIcon = tool.icon;
        }
        if (drawn) {
          drawn.style.color = typeof drawing.inputs.color === 'string' ? drawing.inputs.color : '';
        }
        const prices =
          tool.price === 'none'
            ? ''
            : few(drawing.points)
                .map(({ price }) => main.format(price))
                .join(' – ');
        const own = typeof drawing.inputs.text === 'string' ? drawing.inputs.text : '';
        const titled = own ? `${name}: ${own}` : name;
        setText(title, titled);
        const times = timeOf(tool) === 'none' ? '' : places(item, tool);
        // Several can be of one tool.
        const which = [titled, prices || times].filter(Boolean).join(' ');
        const [from, upTo] = [drawing.from, drawing.upTo].map((each) => (isInterval(each) ? text(each) : null));
        const limits = isLonger(drawing.from, drawing.upTo)
          ? ''
          : from && upTo
            ? text('Only from {from} to {to}', { from, to: upTo })
            : from
              ? text('Only from {interval}', { interval: from })
              : upTo
                ? text('Only up to {interval}', { interval: upTo })
                : '';
        const note = isChanged
          ? text('Prices have changed')
          : isMissing(key)
            ? text('Starts before the bars that are loaded')
            : limits;
        [prices, times, note].forEach((line, i) => setText(details[i]!, line));
        details[2]!.style.color = isChanged ? popoverColors(state().theme).clear(WARNING, 4.5) : MUTED.color;
        words.style.opacity = drawing.hidden ? '0.5' : '1';
        picker.title = text('Show on the chart');
        setState(picker, 'aria-pressed', drawings.state.selected === key);
        for (const { name, toggle, set } of icons) {
          nameButton(toggle, `${name === 'hidden' ? text('Hide') : text('Lock')}: ${which}`);
          set(drawing[name] ?? false);
        }
        nameButton(bin, `${text('Delete')}: ${which}`);
      },
    };
  };

  let asked: string | null = null; // the symbol that the question is about
  const isAllLocked = () => drawings.state.drawings.every(({ drawing }) => drawing.locked);
  const hideAll = button(foot);
  const lockAll = button(foot);
  const deleteAll = button(foot);
  const question = shielded(foot, 'span', { display: 'none', flex: '1 1 100%' }, { role: 'alert' });
  const [yes, no] = [
    button(foot, {}, { border: 'destructive', fill: 'field', color: 'surface-destructive' }),
    button(foot),
  ];
  const ask = (next: boolean) => {
    asked = next ? drawings.symbolId : null;
    show();
    (next ? no : deleteAll).focus({ preventScroll: true });
  };
  press(hideAll, () => drawings.hideAll(!drawings.state.allHidden));
  press(lockAll, () => drawings.lockAll(!isAllLocked()));
  press(deleteAll, () => ask(true));
  press(no, () => ask(false));
  press(yes, () => {
    asked = null;
    panel.focus();
    drawings.removeAll();
    show(); // if all of them are locked, nothing else changes
  });

  const show = () => {
    panel.setTitle(title());
    const { drawings: items, allHidden } = drawings.state;
    const isOther = asked !== null && asked !== drawings.symbolId;
    let hasLostFocus = isOther && foot.contains(focusedIn(foot));
    if (isOther) {
      asked = null;
    }
    const isAsking = asked !== null;
    for (const key of [...rows.keys()]) {
      if (items.some(({ drawing }) => drawing.key === key)) {
        continue;
      }
      const { element } = rows.get(key)!;
      hasLostFocus ||= element.contains(focusedIn(element));
      rows.delete(key);
    }
    const elements = items.map((item) => {
      const { key } = item.drawing;
      const row = rows.get(key) ?? createRow(key);
      rows.set(key, row);
      row.show(item);
      return row.element;
    });
    arrange(list, elements);
    const isEmpty = !items.length;
    const gone = !isEmpty ? [] : allHidden ? [lockAll, deleteAll] : [foot];
    hasLostFocus ||= gone.some((element) => element.contains(focusedIn(element)));
    none.style.display = isEmpty ? 'block' : 'none';
    foot.style.display = isEmpty && !allHidden ? 'none' : 'flex';
    const see = (element: HTMLElement, isSeen: boolean) => (element.style.display = isSeen ? 'flex' : 'none');
    see(hideAll, !isAsking);
    see(lockAll, !isAsking && !isEmpty);
    see(deleteAll, !isAsking && !isEmpty);
    for (const element of [question, yes, no]) {
      see(element, isAsking);
    }
    setText(hideAll, text('Hide all'));
    setState(hideAll, 'aria-pressed', allHidden);
    setText(lockAll, text('Lock all'));
    setState(lockAll, 'aria-pressed', isAllLocked());
    setText(deleteAll, text('Delete all'));
    setText(question, isAsking ? text('Delete all drawings of this symbol? Locked ones stay.') : '');
    setText(yes, text('Delete all'));
    setText(no, text('Cancel'));
    if (!hasLostFocus) {
      return;
    }
    // Or the focus would be nowhere, and then Escape does not reach the panel.
    if (isEmpty) {
      panel.focus();
    } else {
      hideAll.focus({ preventScroll: true });
    }
  };
  show();
  panel.focus();
  return { show, close: panel.close };
}
