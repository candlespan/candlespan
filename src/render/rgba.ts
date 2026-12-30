// Colors as 0xAABBGGRR.

export function cssColor(rgba: number, opacity: number): string {
  return `rgba(${rgba & 255}, ${(rgba >>> 8) & 255}, ${(rgba >>> 16) & 255}, ${opacity})`;
}

/** `share` of a color, from 0 to 1, and the rest of what is under it. Opaque, whatever the alpha of both is. */
export function mix(rgba: number, under: number, share: number): number {
  const channel = (shift: number) =>
    Math.round(((rgba >>> shift) & 255) * share + ((under >>> shift) & 255) * (1 - share)) << shift;
  return (0xff000000 | channel(16) | channel(8) | channel(0)) >>> 0;
}

/** A translucent color on what is under it. */
export const flatten = (rgba: number, under: number): number => mix(rgba, under, (rgba >>> 24) / 255);
