import { getAllContexts, mount, unmount, type Component } from 'svelte';
import { readable, type Readable } from 'svelte/store';
import type { Content, CustomChart } from '../controls/content.ts';
import type { ChartState } from '../index.ts';

/**
 * A component of the page as the `content` of `customPanel` or `customDialog`. It gets `chart`. Call it while a component is
 * set up, as `getContext`: the one in the panel finds the contexts of that place.
 */
export function chartContent(component: Component<{ chart: CustomChart }>): Content {
  const context = getAllContexts();
  return (element, chart) => {
    const mounted = mount(component, { target: element, props: { chart }, context });
    return () => void unmount(mounted);
  };
}

/** Symbol, interval and the others of the chart that a component in it got, as they are now. */
export const chartState = (chart: CustomChart): Readable<ChartState> =>
  readable(chart.state, (set) => chart.watch(set));
