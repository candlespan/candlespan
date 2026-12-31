import {
  defineComponent,
  h,
  onErrorCaptured,
  onScopeDispose,
  shallowRef,
  Teleport,
  type Component,
  type FunctionalComponent,
  type ShallowRef,
} from 'vue';
import type { Content, CustomChart } from '../controls/content.ts';
import type { ChartState } from '../index.ts';
import { focusFirstField } from '../wrappers/focus.ts';

/** What stands in one panel or dialog while it is open. */
interface Place {
  readonly host: HTMLElement;
  readonly chart: CustomChart;
}

/** What Vue says of an error in a handler of an event: words, and in a build for production a link with the number of the kind. */
const IN_HANDLER = /event handler$|#runtime-[56]$/;

/** Tells the chart what fails while Vue renders. Without it one panel would take the page with it. */
const Filled = defineComponent(
  ({ host, chart, component }: Place & { component: Component }) => {
    onErrorCaptured((error, _, info) => {
      if (IN_HANDLER.test(info)) {
        return; // what is shown still stands, with all that was typed
      }
      chart.fail(error);
      return false;
    });
    // Vue calls it for a component that loads later too, when that is there.
    const onVnodeMounted = () => focusFirstField(host);
    return () => h(Teleport, { to: host }, [h(component, { chart, onVnodeMounted })]);
  },
  { props: ['host', 'chart', 'component'] },
);

let lastKey = 0;

/**
 * A component of the page in a panel or a dialog of the chart. It gets `chart`. `content` never changes, so it can be an
 * option of `customPanel` or `customDialog`. `Outlet` goes anywhere into the template, and the component finds what is
 * provided at that place.
 */
export function useChartContent(component: Component<{ chart: CustomChart }>): {
  content: Content;
  Outlet: FunctionalComponent;
} {
  const places = shallowRef<readonly (Place & { key: number })[]>([]);
  const content: Content = (element, chart) => {
    // Of its own, because the chart empties `element` before Vue takes out what it has rendered.
    const host = element.appendChild(document.createElement('div'));
    host.style.display = 'contents';
    const place = { key: ++lastKey, host, chart };
    places.value = [...places.value, place];
    return () => void (places.value = places.value.filter((each) => each !== place));
  };
  return { content, Outlet: () => places.value.map((place) => h(Filled, { ...place, component })) };
}

/** Symbol, interval and the others of the chart that a component in it got, as they are now. */
export function useChartState(chart: CustomChart): Readonly<ShallowRef<ChartState>> {
  const state = shallowRef(chart.state);
  onScopeDispose(chart.watch((now) => void (state.value = now)));
  return state;
}
