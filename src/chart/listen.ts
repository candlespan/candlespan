/** Adds the listeners and returns what removes them all. */
export function listen(
  target: EventTarget,
  listeners: { [K in keyof DocumentEventMap]?: (event: DocumentEventMap[K]) => void },
  options?: AddEventListenerOptions,
): () => void {
  const entries = Object.entries(listeners) as [string, EventListener][];
  for (const [type, listener] of entries) {
    target.addEventListener(type, listener, options);
  }
  return () => {
    for (const [type, listener] of entries) {
      target.removeEventListener(type, listener, options);
    }
  };
}
