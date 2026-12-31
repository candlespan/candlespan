import type { ChartModule, ModuleChart, Pane } from '../../src/module-types.ts';

export interface PinnedOptions {
  controls?: boolean; // a button "Go" and a number field
  own?: boolean; // in a pane of its own, with an axis from 0 to 100
}

/** A module with an element, 20 px high, whose middle stands at a value. */
export function pinned(value: number, { controls, own }: PinnedOptions = {}) {
  const seen = {
    places: [] as ({ y: number; value: number } | null)[], // the crosshair of every call of `place`
    legendHeight: NaN, // of the last frame
    pressed: 0, // the button
    chart: null as ModuleChart | null,
    element: null as HTMLElement | null,
    remove() {},
    /** A test can put another one here. */
    place: (({ y }) => ({ x: 8, y: y(value) - 10 })) as Parameters<Pane['addElement']>[1],
  };
  const module: ChartModule = {
    name: `pinned ${value}`,
    attach(chart) {
      const element = document.createElement('div');
      const style = {
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        boxSizing: 'border-box',
        height: '20px',
        padding: '0 6px',
      };
      Object.assign(element.style, style, { background: '#800080', color: '#ffffff' });
      element.append(`Buy ${value}`);
      if (controls) {
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Go' });
        button.onclick = () => void seen.pressed++;
        const field = Object.assign(document.createElement('input'), { type: 'number', value: '5' });
        for (const { style } of [button, field]) {
          Object.assign(style, { width: '40px', height: '16px', padding: '0', border: '0' });
        }
        element.append(button, field);
      }
      const pane = own ? chart.addPane({ range: { min: 0, max: 100 } }) : chart.main;
      const remove = pane.addElement(element, (frame, crosshair) => {
        seen.places.push(crosshair);
        seen.legendHeight = frame.legendHeight;
        return seen.place(frame, crosshair);
      });
      Object.assign(seen, { chart, element, remove });
    },
  };
  return Object.assign(module, { seen });
}
