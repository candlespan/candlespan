import { rowFinders } from '../controls/row-at.ts';
import type { Found, OwnMenus, PartOwner, Point } from '../menu-rules.ts';
import type { ContextItem, ContextMenu, MenuGroup, MenuPart, MenuPlace, ModuleChart } from '../module-types.ts';
import { OURS } from '../ours.ts';
import { inOrder } from './groups.ts';
import { ownItems } from './own-items.ts';
import { inWindow, placeAt, type MenuControls, type MenuInput } from './place.ts';
import { focusedPart, openAt, type OpenPopup } from './popup.ts';
import { rowItems } from './row-items.ts';
import { watchTriggers, type Triggers } from './triggers.ts';

/** Something that a menu is about. */
interface Thing {
  readonly title: string | undefined;
  readonly items: readonly ContextItem[];
  /** Once it says something else the menu closes, because the thing is not what the trader has seen. */
  now?(): string | undefined;
  readonly isAboutOrder?: boolean;
}

/** Puts together what the modules have for a place, and opens it. It knows none of them. */
export class ContextMenus implements OwnMenus, MenuPart {
  readonly [OURS] = 'menus';
  readonly change: MenuPart['change'];
  private readonly chart: ModuleChart;
  private readonly own: ReturnType<typeof ownItems>;
  private input!: MenuInput;
  private controls!: MenuControls;
  private triggers: Triggers | null = null;
  private shown: { readonly popup: OpenPopup; readonly thing: Thing | undefined } | null = null;

  constructor(chart: ModuleChart, change: MenuPart['change']) {
    this.chart = chart;
    this.change = change;
    this.own = ownItems(chart);
  }

  start(input: MenuInput, controls: MenuControls): void {
    this.input = input;
    this.controls = controls;
    this.triggers = watchTriggers(
      this.root,
      (point) => input.hits.menu(point),
      () => controls.crosshair,
    );
  }

  end(): void {
    this.close();
    this.triggers?.end();
  }

  close(): void {
    this.shown?.popup.close();
  }

  /** In every frame. An order can have been filled meanwhile, and a drawing deleted in another chart. */
  follow(): void {
    const thing = this.shown?.thing;
    // Not in the frame itself: closing gives the focus back, which runs code of the page.
    if (thing?.now && thing.now() !== thing.title) {
      queueMicrotask(() => this.shown?.thing === thing && this.close());
    }
  }

  open(at: Found | Point, isAbove = false): boolean {
    if ('hit' in at) {
      return this.openThing(this.pointOf(at), this.thingOf(at));
    }
    if (isAbove) {
      return this.triggers!.isKey
        ? this.openByKey(at)
        : this.openThing(at, this.rowThing(rowFinders.get(this.root)?.at(inWindow(this.root, at))));
    }
    return this.openPlace(at);
  }

  private get root(): HTMLElement {
    return this.input.chart.dom.root;
  }

  /** What is selected, or the place itself: in the middle of the plot a key would find a thing that nobody means. */
  private openByKey(point: Point): boolean {
    const read = () => this.ask((part) => part.selected?.())[0];
    const selected = read();
    if (selected?.items.length) {
      return this.openThing(point, {
        title: selected.title,
        items: selected.items,
        now: () => read()?.title,
        isAboutOrder: selected.about === 'orders',
      });
    }
    return !this.controls.crosshair && this.openPlace(point);
  }

  private openPlace(point: Point): boolean {
    const place = placeAt(this.input, this.controls, point);
    return this.show(
      point,
      place,
      inOrder([...this.own(this.controls, place), ...this.ask((part) => part.items?.(place))]),
    );
  }

  private openThing(point: Point, thing: Thing | null): boolean {
    if (!thing?.items.length) {
      return false;
    }
    return this.show(
      point,
      placeAt(this.input, this.controls, point),
      [{ title: thing.title, items: thing.items }],
      thing,
    );
  }

  private thingOf({ hit, layer, at }: Found): Thing | null {
    const { items, title } = hit;
    if (items === 'row') {
      return this.rowThing(rowFinders.get(this.root)?.of(layer));
    }
    return items ? { title, items: items(at), now: () => hit.title, isAboutOrder: Boolean(hit.guarded) } : null;
  }

  private rowThing(row: ReturnType<NonNullable<ReturnType<typeof rowFinders.get>>['of']> | undefined): Thing | null {
    return row ? { title: row.label, items: rowItems(row, this.chart.text) } : null;
  }

  private pointOf({ layer, at }: Found): Point {
    const drawn = this.input.chart.drawn();
    const pane = drawn?.panes.findIndex(({ layers }) => layers.includes(layer)) ?? -1;
    return { x: at.x, y: at.y + (drawn?.layout.panes[pane]?.top ?? 0) };
  }

  /** What the modules have, in their order. What an item throws later is a failure of its module, too. */
  private ask(read: (part: MenuPart) => MenuGroup | null | undefined): readonly MenuGroup[] {
    return this.others().flatMap(([part, module]) => {
      let group: MenuGroup | null | undefined;
      module.run(() => {
        const given = read(part);
        group = given && {
          ...given,
          items: given.items.map((item) => ({
            ...item,
            run: () => void (module.left || module.run(() => item.run())),
          })),
        };
      });
      return group ?? [];
    });
  }

  /** In the order of the modules in the list, which can be another one than that in which they came. */
  private others(): [MenuPart, PartOwner][] {
    const { parts, chart } = this.input;
    return ([...parts] as [MenuPart, PartOwner][])
      .filter(([, module]) => !module.left)
      .sort(([, one], [, other]) => chart.orderOf(one) - chart.orderOf(other));
  }

  /** True also when a module shows its own: then the browser must not open one over it. */
  private show(point: Point, place: MenuPlace, groups: readonly MenuGroup[], thing?: Thing): boolean {
    if (!groups.length) {
      return false;
    }
    this.close();
    const title = thing?.title;
    let left = groups;
    for (const [part, module] of this.others()) {
      const menu: ContextMenu = { place, title, groups: left, ...inWindow(this.root, point) };
      module.run(() => void (left = part.change ? [...part.change(menu)] : left));
    }
    left = left.filter(({ items }) => items.length);
    if (!left.length) {
      return true;
    }
    const { chart, root } = this;
    const before = focusedPart(root);
    const popup = openAt(
      root,
      point,
      { name: title ?? chart.text('Chart'), groups: left, isAboutOrder: Boolean(thing?.isAboutOrder) },
      {
        pick(run) {
          try {
            run();
          } catch (error) {
            chart.reportError(error);
          }
        },
        closed: (hadFocus) => {
          this.shown = null;
          if (!hadFocus) {
            return;
          }
          before?.focus({ preventScroll: true });
          if (!before || focusedPart(root) !== before) {
            chart.focus();
          }
        },
      },
    );
    this.shown = { popup, thing };
    return true;
  }
}
