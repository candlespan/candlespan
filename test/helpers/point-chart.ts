import { pointInPane, type Point } from '../../src/chart/hits.ts';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import { TakenInputs } from '../../src/chart/taken-inputs.ts';
import type { AttachedModule } from '../../src/host/attached-module.ts';
import type { Frame, InputGesture } from '../../src/module-types.ts';
import { pointInput, type PointInput } from '../../src/point-input.ts';
import type { Bar } from '../../src/types.ts';
import { drawnPanes } from './drawn-panes.ts';
import { takenInput, type TakenInputOptions } from './taken-input.ts';

// The rules listen to the window, and what they do with that is in the browser tests.
globalThis.addEventListener ??= () => {};

/** In the plot of the main pane: the price is 178 and the bar -32. */
export const DOWN = { x: 50, y: 122 };

/** A module as the chart sees it. As the real one it leaves with its first failure, and its cancels and its cleanup run then. */
export function fakeModule(heard: string[] = []) {
  const failures: unknown[] = [];
  const failed = (error: unknown) => {
    failures.push(error);
    module.leave();
  };
  const module = {
    left: false,
    open: new Set<(reason: string) => void>(),
    run(run: () => unknown): boolean {
      try {
        const result = run();
        if (result instanceof Promise) {
          result.catch(failed);
        }
        return true;
      } catch (error) {
        failed(error);
        return false;
      }
    },
    leave() {
      if (module.left) {
        return;
      }
      module.left = true;
      for (const cancel of [...module.open]) {
        module.run(() => cancel('module'));
      }
      heard.push('cleaned');
    },
  };
  return { module: module as typeof module & AttachedModule, failures };
}

/** A chart whose input can be taken. `pointer` is one that goes down there: who had its press has it until it is up. */
export function pointChart() {
  let timers: { readonly at: number; readonly run: () => void }[] = [];
  let now = 0;
  const chart = {
    drawn: drawnPanes() as Drawn | null,
    held: [] as boolean[],
    changed: 0, // how often an input has come or gone
    closed: false,
    clear() {}, // code of modules
    repaints: 0,
    focused: 0,
    get timers() {
      return timers.length;
    },
    pass(milliseconds: number) {
      now += milliseconds;
      const due = timers.filter(({ at }) => at <= now);
      timers = timers.filter(({ at }) => at > now);
      for (const { run } of due) {
        run();
      }
    },
    get frame(): Frame {
      return chart.drawn!.frames[0]!;
    },
    /** The picture has other bars now. */
    showBars(bars: readonly Bar[]) {
      const { frames, ...drawn } = chart.drawn!;
      chart.drawn = { ...drawn, frames: frames.map((frame): Frame => ({ ...frame, bars })) };
    },
  };
  const inputs = new TakenInputs({
    input: {
      root: { focus: () => void chart.focused++ } as unknown as HTMLElement,
      beside: () => [],
      escape: () => inputs.cancel('escape'),
      frame: () => chart.drawn?.frames[0] ?? null,
      at: (point, touch) => chart.drawn && pointInPane(chart.drawn, 0, point, touch),
      hold: (on) => void chart.held.push(on),
      repaint: () => void chart.repaints++,
    },
    clear: () => chart.clear(),
    changed: () => void chart.changed++,
    isClosed: () => chart.closed,
    after(milliseconds, run) {
      const timer = { at: now + milliseconds, run };
      timers.push(timer);
      return () => (timers = timers.filter((each) => each !== timer));
    },
  });
  let owner: InputGesture | null = null;
  const pointer = {
    /** Whether somebody could have it. */
    press(point: Point = DOWN, touch = false): boolean {
      owner = inputs.isSecond(point) ? null : inputs.gesture;
      owner?.press(point, touch);
      return owner !== null;
    },
    drag: () => owner?.drag(),
    move: (point: Point) => owner?.move(point),
    release: (point: Point = DOWN) => owner?.release(point),
    grabs: () => owner?.grabs(),
    takes: () => owner?.takes(),
    /** As a mouse that does not move. */
    click(point: Point = DOWN) {
      pointer.press(point);
      return pointer.release(point);
    },
  };
  return { chart, inputs, pointer };
}

/** With an input that is on. `changes`: other functions than those that write down what they hear. */
export function takenChart(options?: TakenInputOptions, changes: Partial<PointInput> = {}) {
  const parts = pointChart();
  const input = takenInput(options);
  const { heard } = input;
  const { module, failures } = fakeModule(heard);
  const taken = parts.inputs.take(pointInput({ ...input, ...changes }), module);
  return { ...parts, input, heard, module, failures, taken };
}
