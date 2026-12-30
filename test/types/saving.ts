// `saved`, `onSave` and `open` know the modules of the chart.
import { createChart, type Chart, type Datafeed, type SavedChart } from '../../src/index.ts';
import { volume } from '../../src/volume.ts';
import { levels } from './settings.ts';

declare const place: HTMLElement, datafeed: Datafeed, text: string, stored: SavedChart;
const base = { symbol: 'ACME', interval: '1h', datafeed } as const;

const chart = createChart(place, { ...base, modules: [volume(), async () => levels()], saved: JSON.parse(text) });
createChart(place, { ...base, modules: [volume()], saved: chart.saved });
createChart(place, {
  ...base,
  modules: [volume(), levels()],
  onSave(now, before) {
    now.layout?.volume?.height satisfies number | undefined;
    before.person?.['acme-levels']?.width satisfies number | undefined;
  },
});
const kept = createChart(place, { ...base, modules: [volume()], saved: stored });
kept.modules.volume?.update({ height: 0.3 });
// @ts-expect-error what was stored somewhere does not say which modules the chart has
kept.modules.drawings;
chart.saved.layout?.['acme-levels']?.prices satisfies readonly number[] | undefined;
chart.open(stored);
chart.open(chart.saved);
chart.open({ layout: { volume: { height: 0.3 } } });
chart.update({ onSave: () => localStorage.setItem('chart', JSON.stringify(chart.saved)) });
// @ts-expect-error a wrong name
chart.open({ layout: { volume: { heigth: 0.3 } } });
// @ts-expect-error a wrong value
chart.open({ layout: { 'acme-levels': { prices: '47' } } });
// @ts-expect-error no such module on this chart
chart.saved.layout?.drawings;
// @ts-expect-error the symbol is not part of it
chart.open({ symbol: 'ACME' });
// @ts-expect-error it counts once, at the start. Later it is `open`
chart.update({ saved: stored });
export const any: Chart = chart;
