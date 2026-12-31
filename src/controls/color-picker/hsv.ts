/** `hue` up to 360, the others up to 100. All are whole numbers, as somebody sees and types them. */
export interface Hsv {
  readonly hue: number;
  readonly saturation: number;
  readonly brightness: number;
}

export function toHex({ hue, saturation, brightness }: Hsv): string {
  const part = (n: number) => {
    const k = (n + hue / 60) % 6;
    const share = brightness / 100 - ((brightness * saturation) / 10_000) * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(share * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}

/** A gray has no hue of its own, and black no saturation either: those stay as they were. */
export function toHsv(hex: string, was: Hsv = { hue: 0, saturation: 0, brightness: 0 }): Hsv {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const sixth = max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  return {
    hue: range ? Math.round(sixth * 60 + 360) % 360 : was.hue,
    saturation: max ? Math.round((range / max) * 100) : was.saturation,
    brightness: Math.round(max * 100),
  };
}

/** '#rrggbb' of what was typed, also without the '#' and with three digits. */
export function readHex(typed: string): string | null {
  const digits = /^\s*#?([\da-f]{6}|[\da-f]{3})\s*$/i.exec(typed)?.[1]?.toLowerCase();
  if (!digits) {
    return null;
  }
  return `#${digits.length === 3 ? digits.replace(/./g, '$&$&') : digits}`;
}
