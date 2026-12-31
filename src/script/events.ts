/** So little of the larger one is a rounding error. In a market that stands still a price would cross its average again and again. */
const ROUNDING = 1e-12;

/** 1 where `a` goes above `b`, -1 where it goes below, else 0. */
function crossing(): (a: number, b: number) => number {
  let side = 0;
  return (a, b) => {
    const apart = a - b;
    if (!Number.isFinite(apart) || Math.abs(apart) <= ROUNDING * Math.max(Math.abs(a), Math.abs(b))) {
      return 0;
    }
    const before = side;
    side = Math.sign(apart);
    return before && side !== before ? side : 0;
  };
}

const crossed = (fits: (way: number) => boolean) => (): ((a: number, b: number) => boolean) => {
  const next = crossing();
  return (a, b) => fits(next(a, b));
};
export const crosses = crossed((way) => way !== 0);
export const crossesAbove = crossed((way) => way > 0);
export const crossesBelow = crossed((way) => way < 0);

export function barsAgo(): (condition: boolean) => number {
  let bars = NaN;
  return (condition) => (bars = condition ? 0 : bars + 1);
}

/** A missing value is kept too: the one before would be yesterday's as that of today. */
export function keep(): (condition: boolean, value: number) => number {
  let kept = NaN;
  return (condition, value) => {
    if (condition) {
      kept = Number.isFinite(value) ? value : NaN;
    }
    return kept;
  };
}
