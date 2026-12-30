/** Whole numbers between two limits, always the same ones for a seed from 1 on. Park-Miller, as in generateBars. */
export function numbers(seed: number) {
  let state = seed;
  return (from: number, to: number) => {
    state = (state * 48271) % 2147483647;
    return from + (state % (to - from + 1));
  };
}
