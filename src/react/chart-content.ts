import {
  Component,
  createElement,
  Suspense,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Content, CustomChart } from '../controls/content.ts';
import type { ChartState } from '../index.ts';
import { focusFirstField } from '../wrappers/focus.ts';

/** What stands in one panel or dialog while it is open. */
interface Place {
  key: number;
  host: HTMLElement;
  chart: CustomChart;
}

type Render = (chart: CustomChart) => ReactNode;

/** Tells the chart what fails while React renders. Without it one panel would take the page with it. */
class Guard extends Component<{ chart: CustomChart; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override componentDidCatch(error: unknown) {
    this.props.chart.fail(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Filled({ render, chart, host }: { render: Render; chart: CustomChart; host: HTMLElement }) {
  useLayoutEffect(() => focusFirstField(host), [host]);
  return render(chart);
}

let lastKey = 0;

/**
 * A component of the page in a panel or a dialog of the chart. `content` never changes, so it can be an option of
 * `customPanel` or `customDialog`. `portal` goes anywhere into what the component around it renders, and the component
 * finds the contexts of that place.
 */
export function useChartContent(render: Render): [content: Content, portal: ReactNode] {
  const [places, setPlaces] = useState<readonly Place[]>([]);
  const [content] = useState(() => {
    const content: Content = (element, chart) => {
      // Of its own, because the chart empties `element` before React takes out what it has rendered.
      const host = element.appendChild(document.createElement('div'));
      host.style.display = 'contents';
      const place = { key: ++lastKey, host, chart };
      setPlaces((places) => [...places, place]);
      return () => setPlaces((places) => places.filter((each) => each !== place));
    };
    return content;
  });
  const portal = places.map(({ key, host, chart }) => {
    // Or one that loads would hide the page around the chart.
    const filled = createElement(Suspense, { fallback: null }, createElement(Filled, { render, chart, host }));
    return createPortal(createElement(Guard, { chart, children: filled }), host, String(key));
  });
  return [content, portal];
}

/** Symbol, interval and the others of the chart that a component in it got. Renders it again when they change. */
export function useChartState(chart: CustomChart): ChartState {
  return useSyncExternalStore(chart.watch, () => chart.state);
}
