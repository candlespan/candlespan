import type { ChartController } from './chart/chart-controller.ts';
import type { Found, Point } from './chart/hits.ts';
import type { ModuleInput } from './chart/module-input.ts';
import type { MenuRules } from './module-types.ts';

export type { Found, Point };

/** The module of a part, and how to call its functions: what they throw is a failure of that module. */
export interface PartOwner {
  readonly left: boolean;
  run(run: () => void): boolean;
}

/** All menus of one chart, what `contextMenu` really gives. `open` says whether something has opened. */
export interface OwnMenus extends MenuRules {
  /** `controls`: what a pointer and the keys do. */
  start(input: Pick<ModuleInput, 'chart' | 'hits' | 'parts'>, controls: ChartController): void;
  /** That of a thing, or of a place. `isAbove`: only of what lies there above everything that is drawn. */
  open(at: Found | Point, isAbove?: boolean): boolean;
}
