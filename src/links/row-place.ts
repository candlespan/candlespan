import { element } from '../controls/element.ts';
import type { LinksChart } from '../link-rules.ts';

/** Where the row and the dock of a chart stand while they are in an element of the page. */
export class RowPlace {
  private readonly around: LinksChart['dom']['around'];

  constructor(around: LinksChart['dom']['around']) {
    this.around = around;
  }

  /** See `ChartLink`. */
  put(page: HTMLElement | null, isShown: boolean): void {
    const { around } = this;
    if (page !== (around.place?.page ?? null)) {
      const place = page && { page, holder: element(null, 'div', {}, { 'data-part': 'row-place' }) };
      if (place) {
        page.append(place.holder);
        place.holder.addEventListener('pointerdown', this.measure, { capture: true });
        place.holder.addEventListener('focusin', this.measure);
      }
      around.setPlace(place);
    }
    if (around.place) {
      around.place.holder.style.display = isShown ? 'block' : 'none';
    }
  }

  /** What opens from them ends inside of the window. */
  private readonly measure = () => {
    for (const part of [this.around.row, this.around.dock]) {
      if (part.isConnected) {
        part.style.setProperty('--candlespan-height', `${innerHeight - part.getBoundingClientRect().bottom}px`);
      }
    }
  };
}
