// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import { createChart, type Datafeed } from '../../src/index.ts';
import { priceScale, type PriceScaleApi, type PriceScaleOptions, type ScaleChoice } from '../../src/scales.ts';

declare const box: HTMLElement;
declare const datafeed: Datafeed;

const chart = createChart(box, { symbol: 'AAPL', interval: '1D', datafeed, modules: [priceScale()] });
const api = chart.modules.priceScale!;
api.use({ scale: 'logarithmic' });
api.use({});
api.use(api.now);
api.use({ scale: api.now.scale === 'linear' ? 'logarithmic' : 'linear' });
// @ts-expect-error no such scale
api.now.scale === 'log';
// @ts-expect-error it may have failed or left the list
chart.modules.priceScale.use({});
// @ts-expect-error no such scale
api.use({ scale: 'log' });
api.use({ labels: 'percent', since: '2026-03-12' });
api.use({ since: null });
api.use({ labels: 'index' });
// @ts-expect-error a later version may have it
api.use({ labels: 'change' });
// @ts-expect-error a choice, and no word
api.use('logarithmic');
// @ts-expect-error read only
api.now = { scale: 'linear' };

// --- the options
// @ts-expect-error no such scale
priceScale({ initial: { scale: 'log' } });
// @ts-expect-error a day is a text
priceScale({ initial: { since: 5 } });
// @ts-expect-error this version does not have it
priceScale({ available: ['change'] });
// @ts-expect-error linear is always there
priceScale({ available: ['linear'] });
// @ts-expect-error no such option
priceScale({ menus: false });
// @ts-expect-error the chart does not wait for it
priceScale({ initial: async () => ({ scale: 'linear' }) });
api.update({ available: [], controls: false, onChange: undefined });
// @ts-expect-error it only counts at the start
api.update({ initial: { scale: 'linear' } });

// --- saved as JSON and given back
const saved: ScaleChoice = JSON.parse('{}');
priceScale({ initial: saved, onChange: ({ scale }) => scale === 'linear' });
// @ts-expect-error undefined is the default, and null is none
priceScale({ initial: null });
// @ts-expect-error what a trader has chosen is kept by the chart, so nobody has to ask again
priceScale({ initial: () => null });
export const typed: PriceScaleOptions = {
  available: ['logarithmic', 'percent', 'index'],
  initial: saved,
  onChange: (choice: ScaleChoice) => void choice,
};
export const shown = (each: Pick<PriceScaleApi, 'now'>) => each.now.scale;
shown(api);
