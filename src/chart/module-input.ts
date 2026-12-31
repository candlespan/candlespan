import type { Clock } from '../clock.ts';
import type { OwnMenus, PartOwner } from '../menu-rules.ts';
import type { HitList, MenuPart, MenuRules } from '../module-types.ts';
import { OURS } from '../ours.ts';
import type { ChartDom } from './chart-dom.ts';
import type { ChartController } from './chart-controller.ts';
import type { Gesture } from './gesture.ts';
import { HitGesture, type HitEnd } from './hit-gesture.ts';
import { HitListPlace } from './hit-list-place.ts';
import { pointInPane, type Found, type Point } from './hits.ts';
import { endRepeats, watchHold } from './hold-guard.ts';
import { ModuleKeys } from './module-keys.ts';
import type { Drawn } from './pane-frame.ts';
import type { HeldScale, PaneSource } from './panes.ts';
import { Selection } from './selection.ts';
import { TakenInputs } from './taken-inputs.ts';

export interface ModuleInputDependencies {
  /** Null without a picture that somebody can see. */
  drawn(): Drawn | null;
  /** Nobody can take the input. */
  isClosed(): boolean;
  hold(held: HeldScale | null): void;
  repaint(): void;
  panes(): readonly PaneSource[];
  /** The place of a module in the list. */
  orderOf(module: PartOwner): number;
  /** The elements in the panes are others now. */
  elementsChanged(): void;
  /** An input was taken or has ended. */
  inputChanged(): void;
  removeCrosshair(): void;
  dom: Pick<ChartDom, 'root' | 'around'>;
  text(english: string): string;
  focus(): void;
  after: Clock['after'];
}

/** What modules let a pointer and the keys do: something to press and to drag, one selected thing, and an input that one of them has taken. */
export class ModuleInput {
  readonly selection = new Selection();
  readonly keys = new ModuleKeys();
  readonly taken: TakenInputs;
  readonly list: HitListPlace;
  readonly hits: HitGesture;
  readonly chart: ModuleInputDependencies;
  /** Of the menus. Two modules can have added the same object. */
  readonly parts = new Set<readonly [MenuPart | MenuRules, PartOwner]>();
  private menus: OwnMenus | null = null;
  private unguard = () => {};

  constructor(chart: ModuleInputDependencies) {
    this.chart = chart;
    const {
      drawn,
      hold,
      repaint,
      dom: {
        root,
        around: { row, left, side, dock, over, inPage },
      },
    } = chart;
    const ask = (at: Found | Point, isAbove?: boolean) =>
      ('hit' in at && at.hit.menu?.(at.at)) || this.menus?.open(at, isAbove);
    this.hits = new HitGesture({
      ask,
      hasMenus: () => !!this.menus,
      drawn,
      hold,
      // With a finger there can still be the crosshair of a tap.
      dragged: repaint,
      watch: watchHold,
      choose: (list: HitList, things: readonly Found[], asked: 'press' | 'menu') => {
        const { layer } = things[0]!;
        this.list.show(list, things, chart.panes().find(({ layers }) => layers.includes(layer))?.key, asked);
      },
    });
    this.list = new HitListPlace({ changed: chart.elementsChanged, text: chart.text, focus: chart.focus, ask });
    this.taken = new TakenInputs({
      input: {
        root,
        beside: () => [row, left, side, dock, over, ...inPage.values()],
        frame: () => drawn()?.frames[0] ?? null,
        at(point, touch) {
          const picture = drawn();
          return picture && pointInPane(picture, 0, point, touch);
        },
        hold(on) {
          const axis = drawn()?.layout.panes[0]!.axis;
          hold(on && axis ? { layer: null, axis } : null);
        },
        repaint,
        escape: () => {
          endRepeats();
          this.taken.cancel('escape');
        },
      },
      clear: () => {
        this.hits.cancel('taken');
        this.selection.lose();
        this.list.close();
        // That of a tap would stand at an old price while the finger is somewhere else. A mouse brings it back.
        chart.removeCrosshair();
      },
      isClosed: chart.isClosed,
      changed: () => {
        this.unguard();
        const { gesture } = this.taken;
        this.unguard = gesture ? watchHold((reason) => this.taken.cancel(reason), gesture) : () => {};
        chart.inputChanged();
      },
      after: chart.after,
    });
  }

  /** Who gets a press, or the mouse. */
  get gesture(): Gesture {
    return this.taken.gesture ?? this.hits;
  }

  /** One that opens the menus takes the place of the one before. */
  addMenu(part: MenuPart | MenuRules, module: PartOwner, controls: ChartController): () => void {
    // A module can add the same one with each change. It has it once, as before.
    const there = [...this.parts].find(([each, owner]) => each === part && owner === module);
    const added = there ?? ([part, module] as const);
    this.parts.add(added);
    if (OURS in part && part[OURS] === 'menus') {
      (this.menus = part as OwnMenus).start(this, controls);
    }
    return () => {
      this.parts.delete(added);
      if (this.menus === part) {
        this.menus = null;
      }
    };
  }

  /** Ends what is held, and the list. With `drops` also an input that was taken, which else goes on. */
  end(reason: HitEnd, drops = false): void {
    this.hits.cancel(reason);
    this.list.close();
    if (drops) {
      this.taken.drop(reason);
    } else {
      this.taken.cancel(reason);
    }
  }
}
