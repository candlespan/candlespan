import type { Clock } from '../../clock.ts';
import { setText } from '../../controls/element.ts';
import { spokenText } from '../../controls/spoken.ts';
import type { Frame, Hit, Hold, ModuleChart, PointerAt } from '../../module-types.ts';
import type { Interval } from '../../types.ts';
import type { ActiveItem } from '../active-list.ts';
import { shownText } from '../later-row.ts';
import { Picking, type PickedTimes } from './picking.ts';
import type { Range } from './ranges.ts';
import type { Around } from './row.ts';
import type { Studies } from './studies.ts';

/** Keys that rest for so long, and an element that has just come, in milliseconds: a screen reader could not follow. */
const [REST, SOON] = [500, 100];

export interface HandsHost {
  /** Whether a trader can change anything. */
  canChange(): boolean;
  dateOf: Around['dateOf'];
  remove(key: string): void;
  /** There is another draft, or something else is selected. */
  changed(): void;
}

/** What a trader does with a study in the plot: picks its bars, selects it, moves it and removes it. */
export class Hands {
  readonly picking: Picking;
  private readonly chart: ModuleChart;
  private readonly studies: Studies;
  private readonly clock: Clock;
  private readonly host: HandsHost;
  private frame: Frame | null = null;
  private selected: string | null = null;
  private letGo = () => {};
  private news: HTMLElement | undefined;
  private waiting = () => {};
  private readonly endKeys: () => void;

  constructor(chart: ModuleChart, studies: Studies, clock: Clock, host: HandsHost) {
    this.chart = chart;
    this.studies = studies;
    this.clock = clock;
    this.host = host;
    const { text, main } = chart;
    this.picking = new Picking({
      clock,
      takeInput: chart.takeInput,
      frame: () => this.frame,
      changed: () => host.changed(),
      placed: (item, times) => studies.placed(item, times),
      crosshair: (time, price) => this.say(`${host.dateOf(time, undefined)}, ${main.format(price)}`, REST),
      said: (what) => this.say(shownText(text, what), SOON),
    });
    this.endKeys = chart.addKeys((event) => this.pressed(event));
  }

  drawn(frame: Frame): void {
    this.frame = frame;
  }

  isSelected(key: string): boolean {
    return key === this.selected;
  }

  /** `item` is a new one, or one on the chart that gets other bars. */
  pick(item: ActiveItem, done: (times: PickedTimes) => void): void {
    this.news ??= this.addNews();
    this.unselect();
    this.picking.start(item, item.entry.id === 'fixed' ? 2 : 1, done);
    this.chart.focus();
    this.say(`${this.chart.text(item.indicator.name)}, ${shownText(this.chart.text, this.picking.says)}`, SOON);
  }

  gripOf(item: ActiveItem): Omit<Hit, 'distance' | 'drag'> | null {
    if (!this.host.canChange() || this.picking.draft) {
      return null;
    }
    const { key, entry, indicator } = item;
    const { from, interval } = entry as { from?: number; interval?: Interval };
    return {
      title: `${this.chart.text(indicator.name)}, ${this.host.dateOf(from!, interval)}`,
      icon: indicator.icon,
      cursor: 'pointer',
      selected: this.isSelected(key),
      press: () => this.select(key),
      items: 'row',
    };
  }

  hold(item: ActiveItem, range: Range, grip: 'from' | 'to' | 'both', at: PointerAt): Hold {
    return this.picking.hold(item, range, grip, at, (times) => this.studies.move(item, times));
  }

  /** The chart goes to another symbol or interval. */
  leave(): void {
    this.picking.end();
    this.unselect();
    this.frame = null;
  }

  end(): void {
    this.leave();
    this.waiting();
    this.endKeys();
  }

  /** Those that have gone are not selected. */
  follow(): void {
    if (this.selected !== null && !this.studies.items.some(({ key }) => key === this.selected)) {
      this.unselect();
    }
  }

  private select(key: string): void {
    this.unselect();
    this.selected = key;
    this.letGo = this.chart.takeSelection(() => {
      this.selected = null;
      this.host.changed();
    });
    this.host.changed();
  }

  private unselect(): void {
    if (this.selected === null) {
      return;
    }
    this.selected = null;
    this.letGo();
  }

  private pressed(event: KeyboardEvent): boolean {
    if (this.picking.pressed(event)) {
      return true;
    }
    const { selected } = this;
    if (selected === null || !this.host.canChange() || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    // A Mac has no Delete key on most keyboards.
    if (!['Delete', 'Backspace'].includes(event.key)) {
      return false;
    }
    this.host.remove(selected);
    return true;
  }

  private addNews(): HTMLElement {
    const news = spokenText(null, { 'aria-live': 'polite' });
    this.chart.addElement('over', news);
    return news;
  }

  /** Of several that wait only the last one is said. */
  private say(text: string, wait: number): void {
    this.waiting();
    this.waiting = this.clock.after(wait, () => this.news && setText(this.news, text));
  }
}
