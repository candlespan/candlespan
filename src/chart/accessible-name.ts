import { focusedIn } from '../controls/element.ts';
import { translate } from '../text.ts';
import type { Interval, Language } from '../types.ts';
import { listen } from './listen.ts';

export interface Named {
  name: string;
  interval: Interval;
  price?: { text: string; time: number } | undefined; // as the chart writes it, and when it did. None without a bar
  timezone?: string; // of the clock of the chart
  language?: Language;
  stale?: string; // the text for a price that is not live
  delayed?: string; // and for one that comes late
}

/**
 * The accessible name of the chart. Without a bar it names no price.
 * A screen reader reads a new name of the focused chart out loud, so while it has focus a new price alone waits. The one
 * that stays there gets old, and so the name says of what time it is.
 */
export class AccessibleName {
  readonly destroy: () => void;
  private readonly root: HTMLElement;
  // From the events: after a window switch the chart is blurred but still the active element.
  private focused = false;
  private latest: Named | undefined;
  private priced = ''; // everything but the price of the written name, empty if it names none

  /** `refresh` calls show() with what the chart has now: no frame may have run since the last bar. */
  constructor(root: HTMLElement, refresh: () => void) {
    this.root = root;
    const update = (focused: boolean) => {
      this.focused = focused;
      // So that the current price is written and not held.
      this.release();
      refresh();
      // A failed draw skips the refresh, but a chart that has no size since then holds prices again.
      this.write();
    };
    this.destroy = listen(root, { focus: () => update(true), blur: () => update(false) });
  }

  show(named: Named): void {
    this.latest = named;
    const { name, interval, price, timezone, language, stale, delayed } = named;
    const rest = JSON.stringify([name, interval, stale, delayed, timezone, language?.locale]);
    if (this.holds && price && this.priced === rest) {
      return;
    }
    this.priced = price ? rest : '';
    this.write();
  }

  /** The next name is written in any case: the held price belongs to bars or to a format that is gone. */
  release(): void {
    this.priced = '';
  }

  private get holds(): boolean {
    // Firefox and WebKit fire no blur when the focused chart is moved, it just stops being the active element.
    // shortcut: after a move of the same size the held price stays there until the next tick, redraw or focus,
    // upgrade when a host moves charts with a quiet feed. Not with a MutationObserver on the page: under zone.js
    // each of its callbacks runs Angular's change detection, which can go on forever.
    return this.focused && focusedIn(this.root) === this.root;
  }

  private write(): void {
    if (!this.latest) {
      return;
    }
    const { name, interval, price, timezone, language, stale, delayed } = this.latest;
    let text = price?.text;
    // Not with a price that is not live or comes late: the time would make it look like a new one.
    if (price?.text && !stale && !delayed && this.holds) {
      const time = new Date(price.time).toLocaleTimeString(language?.locale, { timeZone: timezone });
      text = translate(language, '{price} at {time}', { price: price.text, time });
    }
    const label = [name, translate(language, interval), text, stale, delayed].filter(Boolean).join(', ');
    if (this.root.getAttribute('aria-label') !== label) {
      this.root.setAttribute('aria-label', label);
    }
  }
}
