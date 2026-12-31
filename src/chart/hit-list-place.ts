import type { HitList, OpenHitList } from '../module-types.ts';
import type { Found } from './hits.ts';
import type { PaneSource } from './panes.ts';

/** Where the list stands that something `guarded` has brought, and what a pick does. What it looks like is up to the list. */
export class HitListPlace {
  private readonly chart: {
    /** `withList` gives something else now. */
    changed(): void;
    text(english: string): string;
    focus(): void;
    /** Whether it has opened a menu, or has shown its own. */
    ask(at: Found): boolean | undefined;
  };
  private open: { readonly list: OpenHitList; readonly pane: object | undefined } | null = null;

  constructor(chart: HitListPlace['chart']) {
    this.chart = chart;
  }

  /** With the list among the elements of its pane. It closes when that pane has gone. */
  withList(panes: readonly PaneSource[]): readonly PaneSource[] {
    const { open } = this;
    if (!open) {
      return panes;
    }
    if (!panes.some(({ key }) => key === open.pane)) {
      this.close();
      return panes;
    }
    return panes.map((each) =>
      each.key === open.pane ? { ...each, elements: [...(each.elements ?? []), open.list] } : each,
    );
  }

  /** All of them lie in the pane with this key, undefined for the main one. `asked`: what a pick asks first. */
  show(list: HitList, things: readonly Found[], pane: object | undefined, asked: 'press' | 'menu'): void {
    this.close();
    const { chart } = this;
    const opened = list.open({
      hits: things.map(({ hit }) => hit),
      at: things[0]!.at,
      text: this.chart.text,
      pick(i) {
        const found = things[i]!;
        const { hit, at } = found;
        // It has gone since the last frame.
        if (!hit.title) {
          return;
        }
        if (asked === 'press' || !chart.ask(found)) {
          hit.press?.(at);
        }
      },
      closed: (focus) => {
        this.open = null;
        this.chart.changed();
        if (focus) {
          this.chart.focus();
        }
      },
    });
    if (!opened) {
      return;
    }
    this.open = { list: opened, pane };
    this.chart.changed();
  }

  /** After a frame. */
  refresh(): void {
    this.open?.list.refresh();
  }

  close(): void {
    this.open?.list.close();
  }
}
