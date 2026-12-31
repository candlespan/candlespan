import { hitList } from '../../src/hit-list.ts';
import type { ChartModule, HitList, ModuleChart } from '../../src/module-types.ts';

/** A test can change it at any time. */
export interface PickableThing {
  name: string;
  value: number;
  title?: string | undefined;
  guarded?: boolean;
  menu?: boolean; // it hears of it, and whether it takes it
}

export interface PickableOptions {
  keys?: readonly string[]; // that it takes
  order?: 'front';
  own?: boolean; // in a pane of its own, from 0 to 100
  list?: HitList; // of what is guarded
}

/** Horizontal lines that a press selects, and what the module hears: `press stop`, `lost stop`, `key Delete` and so on. */
export function pickable(
  things: readonly PickableThing[],
  { keys = [], order, own, list = hitList }: PickableOptions = {},
) {
  const seen: string[] = [];
  const at = { chart: undefined as ModuleChart | undefined, y: NaN }; // `y` of the last press or menu
  const module: ChartModule<'pickable'> = {
    name: 'pickable',
    attach(chart) {
      at.chart = chart;
      let selected: string | null = null;
      const pane = own ? chart.addPane({ range: { min: 0, max: 100 } }) : chart.main;
      pane.addLayer({
        order,
        draw(painter, { width, y }) {
          for (const { name, value } of things) {
            painter.line([0, y(value), width, y(value)], name === selected ? 4 : 2, '#ff00ff');
          }
        },
        hit: ({ y: height }, { y }) =>
          things.map((thing) => ({
            distance: Math.abs(y(thing.value) - height),
            guarded: thing.guarded ? list : undefined,
            selected: thing.name === selected,
            get title() {
              return thing.title;
            },
            icon: thing.title && 'M4 12h16',
            press(point) {
              at.y = point.y;
              const { name } = thing;
              chart.takeSelection(() => {
                seen.push(`lost ${name}`);
                selected = null;
                chart.redraw();
              });
              seen.push(`press ${name}`);
              selected = name;
              chart.redraw();
            },
            ...(thing.menu !== undefined && {
              menu(point: { y: number }) {
                at.y = point.y;
                seen.push(`menu ${thing.name}`);
                return thing.menu!;
              },
            }),
          })),
      });
      chart.addKeys(({ key, ctrlKey }) => {
        seen.push(`key ${ctrlKey ? 'Control+' : ''}${key}`);
        return keys.includes(key);
      });
    },
  };
  return Object.assign(module, { seen, at });
}
