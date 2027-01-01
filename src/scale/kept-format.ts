const formats = new Map<string, unknown>();

/** Making a format is slow, and a chart needs the same few in every frame. So one is kept for each `key`. */
export function keptFormat<Format>(key: string, make: () => Format): Format {
  if (!formats.has(key)) {
    formats.set(key, make());
  }
  return formats.get(key) as Format;
}
