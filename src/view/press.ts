import type { InsideChart } from '../inside-rules.ts';
import { toTick } from '../scale/price-labels.ts';
import { placesOf } from '../time/places.ts';
import type { Bar, Interval } from '../types.ts';

/** One press or tap on the bars, on what is empty around them, or on a pane below. */
export interface ChartPress {
  /** When the bar begins that was pressed, in Unix milliseconds, also right of the newest one. Null: before the first bar. */
  readonly time: number | null;
  /** `time` is right of the newest bar, where nobody can know of a holiday. */
  readonly approximate: boolean;
  /** On a tick of the symbol. Null: in a pane below, whose values are no prices. */
  readonly price: number | null;
  readonly bar: Readonly<Bar> | null;
  /** 0: that of the candles, then those below from the top down. */
  readonly pane: number;
  /** In the window, as in an event of the browser, for something that you open there. */
  readonly clientX: number;
  readonly clientY: number;
  /** With a finger. */
  readonly touch: boolean;
}

/** `at` is in the chart, `event` says where that is in the page. Null: there is no picture. */
export function pressOf(
  { picture, loader }: Pick<InsideChart, 'picture' | 'loader'>,
  interval: Interval,
  at: { readonly x: number; readonly y: number },
  event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
): ChartPress | null {
  const { drawn } = picture;
  const pane = drawn?.layout.panes.findIndex(({ top, height }) => at.y < top + height) ?? -1;
  const frame = drawn?.frames[pane];
  if (!frame || !loader.symbol) {
    return null;
  }
  const { bars } = frame;
  const index = frame.index(at.x);
  const approximate = index >= bars.length;
  const price = pane ? NaN : frame.value(at.y);
  return Object.freeze({
    time: approximate ? placesOf(bars, interval, loader.symbol.timezone).timeOf(index) : (bars[index]?.time ?? null),
    approximate,
    price: Number.isFinite(price) ? toTick(price, loader.symbol.tickSize) : null,
    bar: bars[index] ?? null,
    pane,
    clientX: event.clientX,
    clientY: event.clientY,
    touch: event.pointerType === 'touch',
  });
}
