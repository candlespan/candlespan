import type { ModuleChart } from '../module-types.ts';
import type { ChartState, Interval, Readout } from '../types.ts';
import { button } from './button.ts';
import { element, focusedIn, shielded } from './element.ts';

/** What the content of a panel or a dialog can do with the chart. All of it ends with the content. */
export interface CustomChart {
  /** As it is now. */
  readonly state: ChartState;
  /** Calls it now, and after every change. Returns its end. */
  watch(listener: (state: ChartState) => void): () => void;
  /** Calls it now, and after every change of what the chart shows. Returns its end. */
  watchReadout(listener: (readout: Readout | null) => void): () => void;
  update(changes: { symbol?: string; interval?: Interval }): void;
  /** For what must go even if the content throws after it. */
  onCleanup(cleanup: () => void): void;
  /** In the language of the chart. */
  text(english: string, values?: Record<string, string | number>): string;
  /** Aborts when the content goes. */
  readonly signal: AbortSignal;
  close(): void;
  /** For an error that comes later, such as one of a framework: ends the content, and says so with a button to try again. */
  fail(error: unknown): void;
}

/** Fills an empty element of the page, and returns what cleans up. */
export type Content = (element: HTMLElement, chart: CustomChart) => (() => void) | void;

export interface ContentBox {
  readonly element: HTMLElement;
  /** Whether there is content now, or what stands there instead of it. */
  readonly isFilled: boolean;
  fill(content: Content): void;
  /** Ends the content, once. */
  clear(): void;
  /** In the language that the chart has now. */
  speak(): void;
}

/**
 * Where the page shows something of its own. A throw costs only the content: the chart reports it, and the box says so and
 * offers to try again.
 */
export function contentBox(chart: ModuleChart, close: () => void): ContentBox {
  // Not shielded: the rules of the page count in here.
  const box = element(null, 'div', { flex: 'auto', minWidth: '0' }, { 'data-part': 'content' });
  const states = new Set<(state: ChartState) => void>();
  const readouts = new Set<(readout: Readout | null) => void>();
  let state!: ChartState;
  let readout: Readout | null = null;
  let readsAlready = false;
  let end: (() => void) | undefined;
  let speakFailure = () => {};

  const guarded = (run: () => void) => {
    try {
      run();
    } catch (error) {
      chart.reportError(error);
    }
  };
  const tell = <T>(listeners: ReadonlySet<(value: T) => void>, value: T, isCurrent: () => boolean) => {
    for (const listener of [...listeners]) {
      if (isCurrent() && listeners.has(listener)) {
        guarded(() => listener(value));
      }
    }
  };
  chart.watch((next) => {
    state = next;
    tell(states, next, () => state === next);
  });

  const showFailure = (content: Content) => {
    const row = shielded(
      null,
      'div',
      { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' },
      { role: 'alert' },
    );
    const reason = shielded(row, 'span', {});
    const retry = button(row);
    retry.addEventListener('click', () => {
      const hadFocus = box.contains(focusedIn(box));
      fill(content);
      if (!hadFocus || box.contains(focusedIn(box))) {
        return;
      }
      // The button is gone. Only now: a dialog that opens would give the focus to it and not to a field.
      box.tabIndex = -1;
      box.style.outline = 'none';
      box.focus({ preventScroll: true });
      box.addEventListener('blur', () => box.removeAttribute('tabindex'), { once: true });
    });
    speakFailure = () => {
      reason.textContent = chart.text('Could not be shown');
      retry.textContent = chart.text('Retry');
    };
    speakFailure();
    box.replaceChildren(row);
  };

  const clear = () => {
    const last = end;
    end = undefined;
    speakFailure = () => {};
    last?.();
    box.replaceChildren();
  };

  const fill = (content: Content) => {
    clear();
    const life = new AbortController();
    const { signal } = life;
    const cleanups: (() => void)[] = [];
    const endThis = () => {
      if (signal.aborted) {
        return;
      }
      life.abort();
      // The last one first: it can need what came before it.
      while (cleanups.length) {
        guarded(cleanups.pop()!);
      }
    };
    end = endThis;
    const onCleanup = (cleanup: () => void) => {
      // It has closed itself while it was made.
      if (signal.aborted) {
        guarded(cleanup);
      } else {
        cleanups.push(cleanup);
      }
    };
    const listen = <T>(listeners: Set<(value: T) => void>, listener: (value: T) => void, value: () => T) => {
      if (signal.aborted) {
        return () => {};
      }
      const own = (next: T) => listener(next);
      listeners.add(own);
      const stop = () => void listeners.delete(own);
      onCleanup(stop);
      own(value());
      return stop;
    };
    try {
      const cleanup = content(box, {
        get state() {
          return state;
        },
        watch: (listener) => listen(states, listener, () => state),
        watchReadout(listener) {
          if (!readsAlready) {
            readsAlready = true;
            chart.watchReadout((next) => {
              readout = next;
              tell(readouts, next, () => readout === next);
            });
          }
          return listen(readouts, listener, () => readout);
        },
        update: (changes) => void (signal.aborted || chart.update(changes)),
        onCleanup,
        text: chart.text,
        signal,
        close: () => void (signal.aborted || close()),
        fail(error) {
          if (signal.aborted) {
            return;
          }
          endThis();
          chart.reportError(error);
          showFailure(content);
        },
      });
      if (typeof cleanup === 'function') {
        onCleanup(cleanup);
      }
      // It has closed itself or failed, and what it has added after that would stay.
      if (!end) {
        box.replaceChildren();
      } else if (signal.aborted && end === endThis) {
        showFailure(content);
      }
    } catch (error) {
      endThis();
      chart.reportError(error);
      if (end === endThis) {
        showFailure(content);
      }
    }
  };

  return {
    element: box,
    get isFilled() {
      return end !== undefined;
    },
    fill,
    clear,
    speak: () => speakFailure(),
  };
}
