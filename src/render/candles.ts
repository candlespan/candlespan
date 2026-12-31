import type { DrawList } from './draw-list.ts';
import type { SceneInput } from './scene.ts';

/**
 * Widths of a candle in device pixels. `share` is how much of the bar the body takes. That of a thin candle, which is
 * only drawn if there are no wicks, is as wide as the wick.
 */
export function candleWidths(barWidth: number, dpr: number, share: number): { wick: number; body: number } {
  const wick = Math.max(1, Math.floor(dpr));
  const body = Math.max(wick, Math.floor(barWidth * share * dpr));
  // An even difference puts the wick exactly in the middle of the body.
  return { wick, body: body - ((body - wick) % 2) };
}

/** In device pixels. */
export interface CandlePlaces {
  x(index: number): number; // the left edge of the wick
  y(price: number): number;
  start(price: number, size: number): number; // where a shape of at least `size` begins, so that one at the lower edge can be seen
}

export function drawCandles(
  list: DrawList,
  {
    dpr,
    bars,
    visible,
    view,
    colors,
    config,
  }: Pick<SceneInput, 'dpr' | 'bars' | 'visible' | 'view' | 'colors' | 'config'>,
  places: CandlePlaces,
): void {
  if (!visible) {
    return;
  }
  const { width, wicks, hollow } = config.candles;
  const { wick, body } = candleWidths(view.barWidth, dpr, width);
  const thin = view.barWidth * dpr < 3;
  for (let i = visible.from; i <= visible.to; i++) {
    const { open, high, low, close } = bars[i]!;
    const color = close >= open ? colors.up : colors.down;
    const x = places.x(i);
    const top = places.start(high, 1);
    const bottom = Math.max(top + 1, places.y(low));
    const left = x - (body - wick) / 2;
    const bodyTop = places.start(Math.max(open, close), 1);
    const height = Math.max(1, places.y(Math.min(open, close)) - bodyTop);
    // Three wicks: two edges, and a hole that can be seen.
    if (hollow && close > open && Math.min(body, height) >= 3 * wick) {
      const end = bodyTop + height;
      if (wicks && bodyTop > top) {
        list.rect(x, top, wick, bodyTop - top, color);
      }
      list.rect(left, bodyTop, body, wick, color);
      list.rect(left, bodyTop + wick, wick, height - 2 * wick, color);
      list.rect(left + body - wick, bodyTop + wick, wick, height - 2 * wick, color);
      list.rect(left, end - wick, body, wick, color);
      if (wicks && bottom > end) {
        list.rect(x, end, wick, bottom - end, color);
      }
      continue;
    }
    if (wicks) {
      list.rect(x, top, wick, bottom - top, color);
    }
    if (wicks && thin) {
      continue;
    }
    list.rect(left, bodyTop, body, height, color);
  }
}
