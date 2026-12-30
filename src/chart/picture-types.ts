import type { BarLoader, LoaderState } from '../data/loader.ts';
import type { ModuleFailure } from '../host/attached-module.ts';
import type { CrosshairAt, Frame } from '../module-types.ts';
import type { Places } from '../place-rules.ts';
import type { FrameScheduler } from '../render/frame-scheduler.ts';
import type { Renderer } from '../render/renderer.ts';
import type { Palette } from '../render/theme.ts';
import type { ChosenScale } from '../scale/scale-in-use.ts';
import type { ChartError, Language } from '../types.ts';
import type { ChartDom } from './chart-dom.ts';
import type { Crosshair } from './legend-fade.ts';
import type { ModuleMessages } from './module-messages.ts';
import type { Others } from './others.ts';
import type { PaneSource } from './panes.ts';
import type { Settings } from './settings.ts';
import type { ViewState } from './view-state.ts';

/** What there is to show besides the bars. */
export interface Scenery {
  options: Settings;
  page: Pick<Settings, 'timezone'>; // without what modules have over it
  state: LoaderState;
  palette: Palette;
  language: Language;
  crosshair: Crosshair | null;
  cross(frame: Frame): Crosshair | null | undefined; // where a module or another chart holds the crosshair
  panes: readonly PaneSource[]; // the main one first
  scale: ChosenScale; // of the main one, as chosen
  messages: ModuleMessages;
}

export interface PictureDependencies {
  dom: ChartDom;
  renderer: Renderer;
  frames: FrameScheduler;
  now(): number;
  viewState: ViewState;
  loader: Pick<BarLoader, 'bars' | 'symbol' | 'complete' | 'needOlder' | 'dropOldest'>;
  others: Pick<Others, 'now' | 'scale'>;
  /** Null while no module has asked for a place. */
  places(): Pick<Places, 'settle' | 'end'> | null;
  scenery(): Scenery;
  /** Takes the module out and invalidates. This runs code of the page, which may change the chart in any way. */
  remove(failure: ModuleFailure): void;
  report(error: ChartError): void;
  /** At the end of a frame. The state tells it to the page, which may change the chart in any way. */
  shownChanged(): void;
  /** After every frame, with the crosshair of this chart in it. It may change the chart in any way. */
  rendered(crosshair: CrosshairAt | null): void;
}
