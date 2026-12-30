// What the types of the module `themes` allow. Checked by tsc, never run.
import { createChart, type ChartOptions } from '../../src/index.ts';
import { dark, light, themes } from '../../src/theme.ts';

declare const box: HTMLElement;
declare const base: Pick<ChartOptions, 'symbol' | 'interval' | 'datafeed'>;

const looks = themes({
  available: { night: dark, day: () => import('../../src/theme/ledger.ts').then((m) => m.light) },
  initial: 'night',
});
const chart = createChart(box, { ...base, modules: [looks] });
void chart.modules.themes?.use('day');
const current: 'night' | 'day' | null | undefined = chart.modules.themes?.now;
void current;
// @ts-expect-error not one of the names
void chart.modules.themes?.use('dusk');
// @ts-expect-error not one of the names
themes({ available: { night: dark }, initial: 'day' });
// @ts-expect-error a module and not a theme
themes({ available: { night: async () => looks }, initial: 'night' });
// @ts-expect-error a theme changes no layout
themes({ available: { day: { ...light, defaults: { panes: { height: 0.3 } } } }, initial: 'day' });
