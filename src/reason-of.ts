/**
 * Foreign code can throw anything, also what cannot be turned into a text. Never empty: the chart hides an empty message,
 * and its Retry button with it.
 */
export function reasonOf(cause: unknown): string {
  try {
    const message = (cause as { message?: unknown } | null | undefined)?.message;
    const text = String(typeof message === 'string' ? message : (cause ?? ''));
    if (text.trim()) {
      return text;
    }
  } catch {}
  return 'unknown reason';
}

/** `instanceof` for what foreign code has thrown. It throws itself for a revoked proxy. */
export function isThrown<T>(cause: unknown, type: new (...args: never[]) => T): cause is T {
  try {
    return cause instanceof type;
  } catch {
    return false;
  }
}
