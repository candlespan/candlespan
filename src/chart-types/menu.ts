import { menuInRow, type MenuButtonContent, type MenuOpener, type RowMenu } from '../controls/menu-button.ts';
import type { ControlPlace } from '../controls/place.ts';
import type { ModuleChart } from '../module-types.ts';
import { candles } from './candles.ts';
import type { ChartTypeDefinition } from './define.ts';

export interface TypesInMenu {
  readonly available: readonly ChartTypeDefinition[];
  readonly chosen: ChartTypeDefinition;
  /** The ids of those that have failed. */
  readonly failed: ReadonlySet<string>;
}

export type TypeMenu = RowMenu & {
  showTypes(types: TypesInMenu | null, place: ControlPlace | false): MenuOpener | undefined;
};

/**
 * The button above the chart with the list of the types. The result shows them, in the language that the chart has then,
 * and takes the button away for null, or for a place that is `false`. `pick` gets the id of the one that the trader wants.
 */
export function createTypeMenu(chart: ModuleChart, pick: (id: string, opener: MenuOpener) => void): TypeMenu {
  const { text } = chart;
  const contentOf = ({ available, chosen, failed }: TypesInMenu): MenuButtonContent => {
    // The button says what is shown, the mark in the list is at what was chosen.
    const shown = failed.has(chosen.id) ? candles : chosen;
    const caption = text(shown.name);
    return {
      name: text('Chart type'),
      caption,
      label: text('Chart type: {type}', { type: caption }),
      icon: shown.icon,
      items: available.map(({ id, name, icon }) => {
        const label = text(name);
        const off = failed.has(id) ? text('{module}: error', { module: label }) : undefined;
        return { key: id, label, icon, choice: { is: 'one', on: id === chosen.id }, off };
      }),
    };
  };

  const menu = menuInRow(chart, { width: 190, phone: true, kind: 'icon', pick });
  return Object.assign(menu, {
    showTypes: (types: TypesInMenu | null, place: ControlPlace | false) => menu.show(types && contentOf(types), place),
  });
}
