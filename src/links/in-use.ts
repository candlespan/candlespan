const EVENTS = ['pointerdown', 'click', 'input', 'keydown'] as const;

/**
 * Calls it when somebody works on the chart in one of these parts, and not when a pointer or the Tab key only passes. `begin` is
 * called with the press or the key, and what it returns once that is known to be a use.
 */
export function watchUse(parts: readonly HTMLElement[], begin: () => () => void): () => void {
  const heard = (event: Event) => {
    const use = begin();
    if (event.type !== 'keydown') {
      return use();
    }
    // Whoever takes a key says so only later, and may keep the event for itself. By then another chart can have been pressed.
    setTimeout(() => event.defaultPrevented && use());
  };
  for (const part of parts) {
    for (const type of EVENTS) {
      part.addEventListener(type, heard, true);
    }
  }
  return () => {
    for (const part of parts) {
      for (const type of EVENTS) {
        part.removeEventListener(type, heard, true);
      }
    }
  };
}
