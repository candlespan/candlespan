import type { PlainStorage } from '../../../src/storage/user.ts';

/** localStorage. `room`: characters of keys and texts, above it `setItem` throws a QuotaExceededError and changes nothing. */
export function memoryStorage(room = Infinity): PlainStorage & { room: number } {
  const texts = new Map<string, string>();
  return {
    room,
    get length() {
      return texts.size;
    },
    key: (index) => [...texts.keys()][index] ?? null,
    getItem: (key) => texts.get(key) ?? null,
    setItem(key, text) {
      const others = [...texts]
        .filter(([name]) => name !== key)
        .reduce((sum, [name, each]) => sum + name.length + each.length, 0);
      if (others + key.length + text.length > this.room) {
        throw new DOMException('The quota has been exceeded', 'QuotaExceededError');
      }
      texts.set(key, text);
    },
    removeItem: (key) => void texts.delete(key),
  };
}
