import { ContextMenus } from './context-menu/menus.ts';
import type { ChartModule, ContextMenu, MenuGroup } from './module-types.ts';

export { customMenuItem } from './context-menu/custom-item.ts';
export type { CustomMenuItemApi, CustomMenuItemOptions, MenuItemChart } from './context-menu/custom-item.ts';
export type { ChartModule, ContextItem, ContextMenu, MenuGroup, MenuPlace } from './module-types.ts';

export interface ContextMenuOptions {
  /**
   * What becomes of a menu before it opens: leave items out by their `key`, sort them, add your own. An empty list: it does not open,
   * and the page can show its own with the same items.
   */
  readonly change?: ((menu: ContextMenu) => readonly MenuGroup[]) | undefined;
}

/**
 * Menus with what can be done with the thing under the pointer. They open with a right click, a finger that rests, the menu
 * key and Shift+F10. Their items come from the modules of the chart. Throws a `TypeError` for a wrong option.
 */
export function contextMenu(options: ContextMenuOptions = {}): ChartModule<'contextMenu'> {
  const { change, ...rest } = options;
  const [unknown] = Object.keys(rest);
  if (unknown !== undefined) {
    throw new TypeError(`contextMenu: unknown option "${unknown}"`);
  }
  if (change !== undefined && typeof change !== 'function') {
    throw new TypeError('contextMenu: "change" must be a function');
  }
  return {
    name: 'contextMenu',
    attach(chart) {
      const menus = new ContextMenus(chart, change);
      chart.addMenu(menus);
      chart.main.addLayer({ draw: () => menus.follow() });
      let about: string | undefined;
      chart.watch(({ symbol, interval, language }) => {
        const now = JSON.stringify([symbol, interval, language]);
        if (now !== about) {
          menus.close();
        }
        about = now;
      });
      return () => menus.end();
    },
  };
}
