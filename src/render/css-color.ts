/** How many colors are remembered. A module may make up a new one for every bar of every frame. */
const LIMIT = 20_000;

/** How a canvas writes a color of sRGB: `#rrggbb`, or `rgba(r, g, b, a)`. Undefined for any other text. */
function parse(style: string): number[] | undefined {
  if (style.startsWith('#')) {
    return [...[1, 3, 5].map((i) => parseInt(style.slice(i, i + 2), 16)), 255];
  }
  const [r, g, b, a] = /^rgba\((\d+), (\d+), (\d+), ([\d.e-]+)\)$/.exec(style)?.slice(1).map(Number) ?? [];
  return a === undefined ? undefined : [r!, g!, b!, Math.round(a * 255)];
}

/** Reads CSS colors as 0xAABBGGRR and throws a `TypeError` for what cannot be painted. */
export function cssColors(): (css: string) => number {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  context.canvas.width = context.canvas.height = 1;
  const known = new Map<string, number>();

  // A canvas silently keeps its old color for values like var(--up), which CSS.supports accepts.
  const paintable = (css: string) =>
    ['#010203', '#040506'].some((probe) => {
      context.fillStyle = probe;
      context.fillStyle = css;
      return context.fillStyle !== probe;
    });

  return (css) => {
    const cached = known.get(css);
    if (cached !== undefined) {
      return cached;
    }
    if (typeof css !== 'string' || !CSS.supports('color', css) || !paintable(css)) {
      throw new TypeError(`Invalid color: ${String(css)}`);
    }
    context.fillStyle = css;
    context.clearRect(0, 0, 1, 1);
    context.fillRect(0, 0, 1, 1);
    // The pixel last: it is noise in a browser that resists fingerprinting.
    const [r, g, b, a] = parse(String(context.fillStyle)) ?? context.getImageData(0, 0, 1, 1).data;
    const rgba = ((a! << 24) | (b! << 16) | (g! << 8) | r!) >>> 0;
    if (known.size === LIMIT) {
      known.clear();
    }
    known.set(css, rgba);
    return rgba;
  };
}
