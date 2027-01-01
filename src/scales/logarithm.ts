interface Range {
  readonly min: number;
  readonly max: number;
}

const NEARLY = 1 - 1e-9; // room for the float error of a comparison

/** A multiple of a step without its float error: 35 * 0.01 is 0.35000000000000003. */
const multiple = (i: number, step: number) => Number((i * step).toPrecision(15));

/** The step grows with the price: a tick needs the next one a share `k` higher, so a step fits up to the place `step / k`. */
function growingTicks({ min, max }: Range, k: number, step: number, offset: number): number[] {
  const ticks: number[] = [];
  let before = 0; // the step before, and the place up to which it fits
  let from = 0;
  for (let n = Math.floor(Math.log10((min + offset) * k)) - 1; ; n++) {
    for (const m of [1, 2, 5]) {
      const own = Math.max(1, Math.ceil((m * 10 ** n) / step - 1e-9)) * step;
      if (own <= before) {
        continue;
      }
      // Beyond this i++ changes nothing, and the loop would never end.
      if (!(Math.max(-min, max) / own < Number.MAX_SAFE_INTEGER)) {
        return ticks;
      }
      const to = own / k / NEARLY;
      for (let i = Math.max(Math.ceil(min / own - 1e-9), Math.floor((from - offset) / own) + 1); ; i++) {
        const tick = multiple(i, own);
        if (tick + offset > to) {
          break;
        }
        // Where two steps meet. Also for a tick out of view, or the one before it would come and go while the axis is moved.
        const last = ticks.at(-1);
        if (last !== undefined && tick - last < (last + offset) * k * NEARLY) {
          ticks.pop();
        }
        if (tick > max + own * 1e-9) {
          return ticks;
        }
        ticks.push(tick);
      }
      before = own;
      from = to;
    }
  }
}

/**
 * Far out: the same pattern in every power of ten, or in every second one, and so on. `decade` is the height of one.
 * They are counted from 100, so that 0 %, which stands there, is always one.
 */
function repeatedTicks({ min, max }: Range, decade: number, step: number, spacing: number, offset: number): number[] {
  const fits = (factor: number) => decade * Math.log10(factor) >= spacing * NEARLY;
  const pattern = fits(2) ? [1, 2, 5] : fits(3) ? [1, 3] : [1];
  const every = Math.ceil((spacing / decade) * NEARLY);
  const ticks: number[] = [];
  for (
    let n = 2 + Math.floor((Math.log10(min + offset) - 2) / every) * every;
    10 ** n * NEARLY <= max + offset;
    n += every
  ) {
    for (const m of pattern) {
      const place = m * 10 ** n;
      const tick = multiple(Math.round((place - offset) / step), step);
      const round = Math.abs(tick + offset - place) <= 10 ** n / 1e6;
      if (round && place >= (min + offset) * NEARLY && place * NEARLY <= max + offset) {
        ticks.push(tick);
      }
    }
  }
  return ticks;
}

/** Round prices, at least `spacing` pixels apart, and the same ones wherever the range is moved. */
export function logTicks(range: Range, height: number, step: number, spacing: number, offset: number): number[] {
  const min = range.min + offset;
  const span = Math.log((range.max + offset) / min);
  // It depends only on the zoom, never on where the range is.
  const k = Math.expm1((spacing * span) / height);
  if (!(min > 0 && height > 0 && k > 0)) {
    return [];
  }
  return k > 0.5
    ? repeatedTicks(range, (height * Math.LN10) / span, step, spacing, offset)
    : growingTicks(range, k, step, offset);
}

export const logarithm = Object.freeze({ to: Math.log, from: Math.exp, ticks: logTicks });
