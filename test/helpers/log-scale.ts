import type { ChartModule, Logarithm, ModuleChart, ScaleSetting } from '../../src/module-types.ts';
import { percent } from '../../src/scale/percent.ts';
import { logarithm } from '../../src/scales/logarithm.ts';

/** In a browser test the setting comes without functions. */
type Setting = Omit<ScaleSetting, 'labels'> & { readonly labels?: 'price' | 'percent' };
const whole = ({ labels, ...setting }: Setting): ScaleSetting => ({
  ...setting,
  ...(labels === 'percent' && { labels: percent }),
});

/** A module named "scales" that sets the price axis. `set` takes another setting later. */
function scaleModule(first: Setting) {
  const seen = { chart: null as ModuleChart | null };
  const module: ChartModule = {
    name: 'scales',
    attach(chart) {
      seen.chart = chart;
      chart.setScale(whole(first));
    },
  };
  return Object.assign(module, {
    seen,
    set: (setting: Setting | null) => seen.chart!.setScale(setting && whole(setting)),
  });
}

export const logScale = (own: Logarithm = logarithm) => scaleModule({ logarithm: own });

export const percentScale = (isLogarithmic = false) =>
  scaleModule({ labels: 'percent', ...(isLogarithmic && { logarithm }) });
