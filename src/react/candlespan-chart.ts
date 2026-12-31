import {
  createElement,
  forwardRef,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ForwardedRef,
  type ReactElement,
} from 'react';
import type { AnyModule, Chart, ChartOptions, ModuleEntry } from '../index.ts';
import { Running } from '../wrappers/running.ts';

/** The options of a chart, and what the element around it gets. `E` stands for the entries of `modules`. */
export interface CandlespanChartProps<E extends ModuleEntry = ModuleEntry> extends ChartOptions<E> {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /**
   * Gets the chart before `useEffect` runs in the components around it, and null when the chart leaves the page.
   * The object is not checked against `E`: TypeScript would refuse `{ current: Chart | null }`.
   */
  ref?: ((chart: NoInfer<Chart<E>> | null) => void) | { current: Chart | null } | null | undefined;
}

const warn = (message: string) => console.warn(`${message} Create it outside of the component or with useMemo.`);

/** What counts only when a chart is made. */
type Start = Pick<ChartOptions, 'saved' | 'barWidth'>;

/** Hands the chart to the ref. Returns what takes it back. */
function give(chart: Chart, ref: NonNullable<ForwardedRef<Chart>>): () => void {
  if (typeof ref !== 'function') {
    ref.current = chart;
    return () => void (ref.current = null);
  }
  const cleanup: unknown = ref(chart);
  // Since React 19 a ref can return one.
  return () => void (typeof cleanup === 'function' ? cleanup() : ref(null));
}

/**
 * A chart that is created once, and from then on only told which props have changed. Prices do not pass through React.
 * Everything besides `className`, `style` and `ref` is an option of the chart.
 */
export const CandlespanChart = forwardRef<Chart, CandlespanChartProps>(function CandlespanChart(
  { className, style, onChange, onError, onSave, saved, barWidth, ...others },
  ref,
) {
  // TypeScript lets every name with a hyphen through, such as `data-testid`, and the chart throws for one it does not know.
  const known = Object.fromEntries(Object.entries(others).filter(([name]) => !name.includes('-'))) as typeof others;
  const box = useRef<HTMLDivElement>(null);
  const running = useRef<Running>(null);
  const newest = useRef({ onChange, onError, onSave });
  const tellSave = useRef<ChartOptions['onSave']>((now, before) => newest.current.onSave?.(now, before));
  // Of the last chart of this mount. Strict Mode and an Activity make another one, with props as old as the last render.
  const left = useRef<Start>(null);
  // Only while there is one: the chart takes what it has told for stored.
  const options: ChartOptions = { ...known, ...(onSave && { onSave: tellSave.current }) };

  // Earlier than all other effects, because any of them can make the chart report something.
  useInsertionEffect(() => {
    // One that was taken away still takes what changes before the chart has heard of that, or nobody would.
    newest.current = { onChange, onError, onSave: onSave ?? newest.current.onSave };
  });

  // Before the browser paints, so that the page and the chart never show two symbols or two themes. Not on a server,
  // where no effect runs and React 18 warns about this one.
  const useCommitEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;
  useCommitEffect(() => running.current?.update(options));

  const start = () =>
    (running.current ??= new Running(
      box.current!,
      options,
      {
        ...(left.current ?? { saved, barWidth }),
        onChange: (state) => newest.current.onChange?.(state),
        onError: (error) => (newest.current.onError ?? console.error)(error), // the default of the chart
      },
      warn,
    ));
  const stop = () => {
    const last = running.current;
    running.current = null;
    if (!last) {
      return;
    }
    const { chart } = last;
    last.destroy();
    // After it, and the object itself: by it the next chart knows what `onSave` has not taken yet.
    left.current = { saved: chart.saved, barWidth: chart.state.barWidth };
  };

  // First of the two, because cleanups run in the same order: whoever has the chart lets go of it while it still works.
  useEffect(() => {
    if (!ref) {
      return;
    }
    try {
      return give(start().chart, ref);
    } catch (error) {
      stop(); // React does not run the effect below then, so nothing else would end the chart.
      throw error;
    }
  }, [ref]);

  // Not a layout effect: React undoes those while a neighbor suspends, and the chart would be built again.
  useEffect(() => {
    start();
    return stop;
  }, []);

  return createElement('div', { ref: box, className, style });
}) as <const E extends ModuleEntry = AnyModule | (() => any) | { title: string; load(): any }>(
  props: CandlespanChartProps<E>,
) => ReactElement;
