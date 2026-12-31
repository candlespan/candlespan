/** Reads #rrggbb and #rrggbbaa, and rgba() as our code writes it, as 0xAABBGGRR. There is no canvas in the unit tests. */
export function readColor(css: string): number {
  const [r, g, b, a = 1] = /^#([\da-f]{2}){3,4}$/.test(css)
    ? [1, 3, 5, 7].map((at) => parseInt(css.slice(at, at + 2) || 'ff', 16) / (at === 7 ? 255 : 1))
    : (/^rgba\((.+)\)$/.exec(css)?.[1]!.split(',').map(Number) ?? []);
  if (b === undefined) {
    throw new TypeError(`Invalid color: ${css}`);
  }
  return ((Math.round(a * 255) << 24) | (b << 16) | (g! << 8) | r!) >>> 0;
}
