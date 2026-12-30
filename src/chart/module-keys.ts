type KeyListener = (event: KeyboardEvent) => boolean;

/** The keys that modules take before the chart does. */
export class ModuleKeys {
  // Replaced and never changed: one that is added or taken away in a call counts from the next key on.
  private listeners: readonly KeyListener[] = [];

  add(listener: KeyListener): () => void {
    const own: KeyListener = (event) => listener(event);
    this.listeners = [own, ...this.listeners];
    return () => {
      this.listeners = this.listeners.filter((each) => each !== own);
    };
  }

  /** Whether one of them has taken it. The newest is asked first. */
  take(event: KeyboardEvent): boolean {
    // Untyped code can return a promise, which is no answer.
    return this.listeners.some((listener) => listener(event) === true);
  }
}
