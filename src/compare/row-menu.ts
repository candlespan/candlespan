import { button, hasTouch } from '../controls/button.ts';
import { paintedHex } from '../controls/contrast.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { colorField } from '../controls/color-field.ts';
import { CHECK } from '../controls/icons.ts';
import { sign } from '../controls/menu.ts';
import { fromRow, itemStyle } from '../controls/popup.ts';
import { smallDialog, type SmallDialog } from '../controls/small-dialog.ts';
import { setState } from '../controls/state.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ComparedItem } from './options.ts';

const WIDTH = 264;
const PANES = ['main', 'own'] as const;
type Pane = (typeof PANES)[number];

export interface RowMenuRules {
  /** The item with this key as it is now. */
  find(key: string): ComparedItem | undefined;
  nameOf(item: ComparedItem): string;
  /** The same symbol stands in the other pane too, and one of a kind is enough there. */
  hasTwin(item: ComparedItem): boolean;
  change(item: ComparedItem, changes: Pick<ComparedItem, 'pane' | 'color'>): void;
}

export interface RowMenu {
  /** `opener` is the button in the row. A second press on it closes the menu. */
  toggle(item: ComparedItem, opener: HTMLElement): void;
  /** After every change of the list, a name or the language. */
  show(): void;
  close(): void;
}

/** Color and pane of a compared symbol. It opens from the row above the chart, as the settings of an indicator do. */
export function rowMenu(chart: ModuleChart, on: RowMenuRules): RowMenu {
  const { text } = chart;
  let state!: Parameters<Parameters<ModuleChart['watch']>[0]>[0];
  let open: { readonly key: string; readonly dialog: SmallDialog; show(item: ComparedItem): void } | undefined;

  const create = ({ key }: ComparedItem, opener: HTMLElement) => {
    // It takes no place in the row.
    const host = shielded(null, 'div', { display: 'contents' }, { 'data-part': 'compare-menu' });
    const takeOff = chart.addElement('top', host);
    const {
      dialog,
      id,
      close,
      show: finish,
    } = smallDialog(
      host,
      fromRow(WIDTH, '40%'),
      '',
      (hadFocus) => {
        open = undefined;
        setState(opener, 'aria-expanded', false);
        if (hadFocus) {
          opener.focus({ preventScroll: true });
          // Its row can be gone, or hidden in a low chart.
          if (focusedIn(opener) !== opener) {
            chart.focus();
          }
        }
        takeOff();
      },
      [opener],
    );
    dialog.style.padding = '10px 5px 5px';
    const title = dialog.firstElementChild as HTMLElement;
    title.style.padding = '0 10px 6px';
    const line = shielded(dialog, 'label', {
      display: 'grid',
      flex: 'none',
      gridTemplateColumns: 'minmax(0, 1fr) 104px',
      alignItems: 'center',
      gap: '12px',
      padding: '4px 10px',
    });
    const caption = shielded(line, 'span', {});
    const place = shielded(line, 'span', { display: 'block', position: 'relative' });
    const color = colorField(place);
    color.element.addEventListener('input', () => {
      const item = on.find(key);
      if (item) {
        on.change(item, { color: color.element.value });
      }
    });
    const group = shielded(
      dialog,
      'div',
      { display: 'block', flex: 'none', paddingTop: '4px' },
      { role: 'group', 'aria-labelledby': id },
    );
    const places = PANES.map((pane: Pane) => {
      const element = button(group, {}, {});
      Object.assign(element.style, itemStyle(), { justifyContent: 'flex-start', fontWeight: '400', outlineOffset: '' });
      element.addEventListener('click', () => {
        const item = on.find(key);
        if (!item || element.getAttribute('aria-disabled') === 'true') {
          return;
        }
        // First: the focus goes back to a button of the row, which then goes with it to the other pane.
        close();
        on.change(item, { pane });
      });
      return { pane, element };
    });
    const show = (item: ComparedItem) => {
      setText(title, on.nameOf(item));
      setText(caption, text('Color'));
      color.show(paintedHex(item.color!, state.theme));
      color.speak(text('Color'), text);
      const symbol = state.info?.name ?? state.symbol;
      const labels = {
        main:
          state.priceLabels === 'index'
            ? text('As an index with {symbol}', { symbol })
            : text('In percent with {symbol}', { symbol }),
        own: text('In a pane of its own'),
      };
      for (const { pane, element } of places) {
        const isHere = item.pane === pane;
        const isOff = !isHere && on.hasTwin(item);
        element.replaceChildren();
        sign(element, isHere ? CHECK : '', '', { color: 'inherit' }, 16);
        const words = shielded(element, 'span', { display: 'block', minWidth: '0', pointerEvents: 'none' });
        words.textContent = isOff
          ? `${labels[pane]}: ${text('{symbol} is there already', { symbol: on.nameOf(item) })}`
          : labels[pane];
        setState(element, 'aria-pressed', isHere);
        setState(element, 'aria-disabled', isOff);
      }
    };
    const item = on.find(key);
    if (item) {
      show(item);
    }
    setState(opener, 'aria-expanded', true);
    open = { key, show, dialog: finish(() => (hasTouch() ? dialog : color.element)) };
  };

  const menu: RowMenu = {
    toggle(item, opener) {
      const isSame = open?.key === item.key;
      open?.dialog.close();
      if (!isSame) {
        create(item, opener);
      }
    },
    show() {
      const item = open && on.find(open.key);
      if (item?.canLoad) {
        open!.show(item);
      } else {
        open?.dialog.close();
      }
    },
    close: () => open?.dialog.close(),
  };
  chart.watch((next) => {
    state = next;
    menu.show();
  });
  return menu;
}
