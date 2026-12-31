/** How many of `length` things in their order come first. `comesFirst` says yes for those, and no for all after them. */
export function countFirst(length: number, comesFirst: (at: number) => boolean): number {
  let [low, high] = [0, length];
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (comesFirst(middle)) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
