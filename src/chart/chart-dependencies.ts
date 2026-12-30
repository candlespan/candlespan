import type { Clock } from '../clock.ts';
import type { ReloadingLoader, SwitchingEvents } from '../data/switching-loader.ts';
import type { SavedChart } from '../module-apis.ts';
import type { FrameScheduler } from '../render/frame-scheduler.ts';
import type { Renderer } from '../render/renderer.ts';
import type { Datafeed } from '../types.ts';
import type { ChartControls } from './chart-controls.ts';
import type { ChartConfig } from './config.ts';
import type { ModuleInput } from './module-input.ts';
import type { PageReports } from './page-reports.ts';
import type { PointerInput } from './pointer-input.ts';

/** What the library gives to each of its charts. */
export interface ChartDependencies {
  renderer: Renderer;
  frames: FrameScheduler;
  /** The time of day in Unix milliseconds. */
  now(): number;
  clock: Pick<Clock, 'after'>;
  reports: PageReports;
  /** By the last text of a chart that is gone, and that nobody has stored: what it was made from. For the chart that goes on with it. */
  unstored: WeakMap<object, SavedChart>;
  createLoader(datafeed: Datafeed, events: SwitchingEvents): ReloadingLoader;
  /** Connects the kinds of user input that are on to the chart. */
  attachInput(
    root: HTMLElement,
    controls: ChartControls,
    input: ChartConfig['input'],
    modules: ModuleInput,
  ): PointerInput;
}
