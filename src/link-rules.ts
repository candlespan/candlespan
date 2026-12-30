import type { ChartController } from './chart/chart-controller.ts';
import type { ChartDom } from './chart/chart-dom.ts';
import type { Crosshair } from './chart/legend-fade.ts';
import type { ChartLink, CrosshairAt, Frame, LinkRules } from './module-types.ts';

export type { Crosshair } from './chart/legend-fade.ts';

/** What the links need of their chart. */
export interface LinksChart {
  readonly dom: Pick<ChartDom, 'root' | 'around'>;
  /** Of the pointer and the keys. */
  readonly own: Pick<ChartController, 'crosshair' | 'showsCrosshair'>;
  readonly picture: { repaint(): void };
  /** Throws for one that has the chart in it. */
  checkElement(element: HTMLElement): void;
}

/** The module that has asked. */
export interface LinkOwner {
  readonly left: boolean;
  /** Called when it leaves. */
  readonly unwatch: (() => void)[];
  run(run: () => void): boolean;
}

/** Between one chart and the others on its page. */
export interface Links {
  of(module: LinkOwner): ChartLink;
  /** Where another chart holds the crosshair. Undefined: that of the pointer counts, if there is one. */
  crossOn(frame: Frame): Crosshair | undefined;
  /** After a frame, with the crosshair of this chart in it. */
  drawn(at: CrosshairAt | null): void;
}

/** What `@candlespan/core/links` really has. */
export interface OwnLinkRules extends LinkRules {
  create(chart: LinksChart): Links;
}
