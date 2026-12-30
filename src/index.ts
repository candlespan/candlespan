import type { ChartControls } from './chart/chart-controls.ts';
import { ChartView } from './chart/chart-view.ts';
import type { ChartConfig } from './chart/config.ts';
import { attachKeyboardInput } from './chart/keyboard-input.ts';
import type { ModuleInput } from './chart/module-input.ts';
import { PageReports } from './chart/page-reports.ts';
import { attachPointerInput, type PointerInput } from './chart/pointer-input.ts';
import { checkOptions, checkRequired } from './chart/settings.ts';
import { unavailableChart } from './chart/unavailable-chart.ts';
import { attachWheelInput } from './chart/wheel-input.ts';
import { systemClock } from './clock.ts';
import { Loader } from './data/loader.ts';
import { SwitchingLoader } from './data/switching-loader.ts';
import type { SavedChart } from './module-apis.ts';
import type { AnyModule, ModuleEntry } from './module-types.ts';
import { browserPageLife, type PageOfStream } from './page-life.ts';
import { createFrameScheduler, type FrameScheduler } from './render/frame-scheduler.ts';
import type { Renderer } from './render/renderer.ts';
import { createWebGlRenderer } from './render/webgl-renderer.ts';
import { ChartError, type Chart, type ChartOptions } from './types.ts';

export type * from './module-apis.ts';
export type * from './module-types.ts';
export * from './types.ts';

// One of each per page, created on first use: all charts share a WebGL context, the frames and one look at the clock.
let renderer: Renderer | undefined;
let frames: FrameScheduler | undefined;
let page: PageOfStream | undefined;
const reports = new PageReports();
const unstored = new WeakMap<object, SavedChart>();

const NO_INPUT = { drag: false, wheel: false, pinch: false, keyboard: false, priceAxis: false };

function attachInput(
  root: HTMLElement,
  controls: ChartControls,
  input: ChartConfig['input'],
  modules: ModuleInput,
): PointerInput {
  const on = input || NO_INPUT;
  const pointer = attachPointerInput(root, controls, on, input ? modules : null);
  const detach = [
    pointer.detach,
    attachWheelInput(root, controls, on),
    ...(on.keyboard ? [attachKeyboardInput(root, controls, modules.keys)] : []),
  ];
  return { ...pointer, detach: () => detach.forEach((each) => each()) };
}

// Only the list decides what `E` is, not where the chart goes: `NoInfer`.
// The default gives the parameters of a module that is written in the list their types. TypeScript checks the whole
// list against it on the way, so it has to accept every entry. `any` and not a promise of a module: that would become
// the result that `import(...).then(...)` is expected to have, and the module that is loaded would lose its type.
export function createChart<const E extends ModuleEntry = AnyModule | (() => any) | { title: string; load(): any }>(
  container: HTMLElement,
  options: ChartOptions<E>,
): NoInfer<Chart<E>>;
// Inside, all modules are alike. Only the caller knows which ones they are.
export function createChart(container: HTMLElement, options: ChartOptions): Chart<ModuleEntry> {
  if (!container?.nodeType) throw new TypeError('createChart needs an element to put the chart in');
  checkOptions(options);
  checkRequired(options);
  try {
    renderer ??= createWebGlRenderer();
  } catch (error) {
    if (!(error instanceof ChartError)) throw error;
    return unavailableChart(container, options, error, reports);
  }
  frames ??= createFrameScheduler();
  page ??= browserPageLife(systemClock);
  return new ChartView(container, options, {
    renderer,
    frames,
    now: Date.now,
    clock: systemClock,
    unstored,
    reports,
    createLoader: (datafeed, events) =>
      new SwitchingLoader((datafeed, events) => new Loader(datafeed, events, page), datafeed, events),
    attachInput,
  });
}
