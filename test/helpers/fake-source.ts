// Without imports of Node, because a page of the browser tests loads it too.
import type { IndicatorSource, SourceState } from '../../src/indicators/source.ts';

/** A list that arrives when the test says so. */
export class FakeSource implements IndicatorSource {
  readonly prefix: string;
  state: SourceState = { status: 'loading', missing: { text: 'no longer in your list' }, groups: [] };
  reloads = 0;
  private readonly listeners = new Set<() => void>();

  constructor(prefix = 'list:') {
    this.prefix = prefix;
  }

  get watchers(): number {
    return this.listeners.size;
  }

  /** What is not in `state` stays. */
  set(state: Partial<SourceState>): void {
    this.state = { ...this.state, ...state };
    this.tell();
  }

  /** Without another state. */
  tell(): void {
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  watch(listener: () => void): () => void {
    const own = () => listener();
    this.listeners.add(own);
    return () => void this.listeners.delete(own);
  }

  reload(): void {
    this.reloads++;
  }
}
